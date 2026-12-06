// Nico Deck Helper — se compila en memoria con Add-Type dentro de powershell.exe
// (binario firmado por Microsoft), por lo que no hay ningún .exe propio sin firmar.
//
// Protocolo por stdin/stdout (UTF-8, una línea por mensaje):
//   petición:  <id>\t<orden>\t<arg1>\t<arg2>...
//   respuesta: <id>\tok\t<datos>   |   <id>\terr\t<mensaje>
//   evento:    evt\t<tipo>\t<datos>
// Solo existe el conjunto cerrado de órdenes de Handle(); no hay ninguna orden para
// ejecutar comandos de consola ni scripts.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace NicoDeck
{
    public static class Native
    {
        [StructLayout(LayoutKind.Sequential)]
        public struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)]
        public struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)]
        public struct HARDWAREINPUT { public uint uMsg; public ushort wParamL, wParamH; }
        [StructLayout(LayoutKind.Explicit)]
        public struct InputUnion
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }
        [StructLayout(LayoutKind.Sequential)]
        public struct INPUT { public uint type; public InputUnion U; }

        public const uint INPUT_KEYBOARD = 1;
        public const uint KEYEVENTF_EXTENDEDKEY = 0x1, KEYEVENTF_KEYUP = 0x2, KEYEVENTF_UNICODE = 0x4;

        [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
        [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint code, uint mapType);
        [DllImport("user32.dll")] public static extern bool LockWorkStation();
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr h);
        [DllImport("gdi32.dll")] public static extern int GetObject(IntPtr h, int size, ref BITMAP bmp);
        [DllImport("powrprof.dll")] public static extern bool SetSuspendState(bool hibernate, bool force, bool disableWake);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);

        [StructLayout(LayoutKind.Sequential)]
        public struct BITMAP { public int bmType, bmWidth, bmHeight, bmWidthBytes; public ushort bmPlanes, bmBitsPixel; public IntPtr bmBits; }
        [StructLayout(LayoutKind.Sequential)]
        public struct SIZE { public int cx, cy; }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        public static extern void SHCreateItemFromParsingName(string path, IntPtr pbc,
            [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv);
    }

    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItemImageFactory
    {
        [PreserveSig] int GetImage(Native.SIZE size, int flags, out IntPtr phbm);
    }

    // ---- Core Audio (volumen absoluto) ----
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] public class MMDeviceEnumeratorCom { }
    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IMMDeviceEnumerator
    {
        int NotImpl1();
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
    }
    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }
    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IAudioEndpointVolume
    {
        int RegisterControlChangeNotify(IntPtr p);
        int UnregisterControlChangeNotify(IntPtr p);
        int GetChannelCount(out int c);
        int SetMasterVolumeLevel(float level, ref Guid ctx);
        int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
        int GetMasterVolumeLevel(out float level);
        int GetMasterVolumeLevelScalar(out float level);
        int SetChannelVolumeLevel(uint ch, float level, ref Guid ctx);
        int SetChannelVolumeLevelScalar(uint ch, float level, ref Guid ctx);
        int GetChannelVolumeLevel(uint ch, out float level);
        int GetChannelVolumeLevelScalar(uint ch, out float level);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
        int GetMute(out bool mute);
    }

    public static class Helper
    {
        static readonly object OutLock = new object();
        static TextWriter Out;
        static Form Ui;
        static NotifyIcon Tray;
        static readonly HashSet<int> Extended = new HashSet<int> {
            0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2C, 0x2D, 0x2E, 0x5B, 0x5C, 0x5D, 0x6F, 0x90,
            0xAD, 0xAE, 0xAF, 0xB0, 0xB1, 0xB2, 0xB3,
        };

        public static void Run()
        {
            Native.SetProcessDPIAware();
            var stdin = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
            Out = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };

            var ready = new ManualResetEvent(false);
            var ui = new Thread(() =>
            {
                Application.EnableVisualStyles();
                Ui = new Form { ShowInTaskbar = false, FormBorderStyle = FormBorderStyle.None, Opacity = 0, Size = new Size(1, 1), StartPosition = FormStartPosition.Manual, Location = new Point(-32000, -32000) };
                Ui.Load += (s, e) => ready.Set();
                Application.Run(Ui);
            });
            ui.SetApartmentState(ApartmentState.STA);
            ui.IsBackground = true;
            ui.Start();
            ready.WaitOne(10000);

            Reply("0", "ok", "ready");
            string line;
            while ((line = stdin.ReadLine()) != null)
            {
                string[] p = line.Split('\t');
                if (p.Length < 2) continue;
                ThreadPool.QueueUserWorkItem(_ =>
                {
                    try { Reply(p[0], "ok", Handle(p)); }
                    catch (Exception e) { Reply(p[0], "err", Clean(e.InnerException != null ? e.InnerException.Message : e.Message)); }
                });
            }
            // El proceso padre ha terminado: se limpia la bandeja y se sale.
            if (Tray != null) OnUi(() => { Tray.Visible = false; Tray.Dispose(); return ""; });
        }

        static string Clean(string s) { return (s ?? "").Replace('\t', ' ').Replace('\n', ' ').Replace('\r', ' '); }

        static void Reply(string id, string status, string data)
        {
            lock (OutLock) Out.WriteLine(id + "\t" + status + "\t" + (data ?? ""));
        }

        static void Event(string type, string data) { Reply("evt", type, data); }

        static string Arg(string[] p, int i) { return p.Length > i ? p[i] : ""; }
        static string FromB64(string s) { return Encoding.UTF8.GetString(Convert.FromBase64String(s)); }
        static string ToB64(string s) { return Convert.ToBase64String(Encoding.UTF8.GetBytes(s ?? "")); }

        static string OnUi(Func<string> f)
        {
            if (Ui == null) throw new Exception("Interfaz no disponible");
            return (string)Ui.Invoke(f);
        }

        static string Handle(string[] p)
        {
            string cmd = p[1];
            switch (cmd)
            {
                case "ping": return "pong";
                case "combo": Combo(ParseKeys(Arg(p, 2))); return "";
                case "text": TypeText(FromB64(Arg(p, 2))); return "";
                case "volset": SetVolume(int.Parse(Arg(p, 2))); return "";
                case "volget": return GetVolume().ToString();
                case "lock": if (!Native.LockWorkStation()) throw new Exception("No se pudo bloquear"); return "";
                case "sleep": Native.SetSuspendState(false, false, false); return "";
                case "shot": return Screenshot(FromB64(Arg(p, 2)));
                case "icon": { string n = FromB64(Arg(p, 2)); int sz = int.Parse(Arg(p, 3)); return OnUi(() => IconPng(n, sz)); }
                case "open": return Open(FromB64(Arg(p, 2)), FromB64(Arg(p, 3)));
                case "pick": return ToB64(OnUi(() => Pick(Arg(p, 2), FromB64(Arg(p, 3)))));
                case "tray": return OnUi(() => SetupTray(FromB64(Arg(p, 2)), FromB64(Arg(p, 3))));
                case "notify": return OnUi(() => Notify(FromB64(Arg(p, 2)), FromB64(Arg(p, 3))));
                case "protect": return Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(FromB64(Arg(p, 2))), null, DataProtectionScope.CurrentUser));
                case "unprotect": return ToB64(Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(Arg(p, 2)), null, DataProtectionScope.CurrentUser)));
                case "focus": { string t = FromB64(Arg(p, 2)); return OnUi(() => Focus(t)); }
                case "trayCheck": return OnUi(() => TrayCheck(Arg(p, 2), Arg(p, 3) == "1"));
                default: throw new Exception("Orden desconocida");
            }
        }

        // ---------- Teclado ----------
        static int[] ParseKeys(string arg)
        {
            string[] parts = arg.Split(',');
            if (parts.Length == 0 || parts.Length > 6) throw new Exception("Combinación no válida");
            var keys = new int[parts.Length];
            for (int i = 0; i < parts.Length; i++)
            {
                int vk = int.Parse(parts[i]);
                if (vk <= 0 || vk > 0xFE) throw new Exception("Tecla no válida");
                keys[i] = vk;
            }
            return keys;
        }

        static Native.INPUT Key(int vk, bool up)
        {
            var inp = new Native.INPUT { type = Native.INPUT_KEYBOARD };
            inp.U.ki.wVk = (ushort)vk;
            inp.U.ki.wScan = (ushort)Native.MapVirtualKey((uint)vk, 0);
            inp.U.ki.dwFlags = (up ? Native.KEYEVENTF_KEYUP : 0) | (Extended.Contains(vk) ? Native.KEYEVENTF_EXTENDEDKEY : 0);
            return inp;
        }

        static void Send(List<Native.INPUT> list)
        {
            var arr = list.ToArray();
            uint sent = Native.SendInput((uint)arr.Length, arr, Marshal.SizeOf(typeof(Native.INPUT)));
            if (sent != arr.Length) throw new Exception("Windows bloqueó la pulsación (¿ventana con privilegios de administrador?)");
        }

        static void Combo(int[] keys)
        {
            var list = new List<Native.INPUT>();
            foreach (int k in keys) list.Add(Key(k, false));
            for (int i = keys.Length - 1; i >= 0; i--) list.Add(Key(keys[i], true));
            Send(list);
        }

        static void TypeText(string text)
        {
            if (text.Length > 4000) throw new Exception("Texto demasiado largo");
            var list = new List<Native.INPUT>();
            foreach (char c in text)
            {
                if (c == '\r') continue;
                if (c == '\n') { list.Add(Key(0x0D, false)); list.Add(Key(0x0D, true)); continue; }
                if (c == '\t') { list.Add(Key(0x09, false)); list.Add(Key(0x09, true)); continue; }
                foreach (bool up in new[] { false, true })
                {
                    var inp = new Native.INPUT { type = Native.INPUT_KEYBOARD };
                    inp.U.ki.wScan = c;
                    inp.U.ki.dwFlags = Native.KEYEVENTF_UNICODE | (up ? Native.KEYEVENTF_KEYUP : 0);
                    list.Add(inp);
                }
                if (list.Count >= 200) { Send(list); list.Clear(); Thread.Sleep(5); }
            }
            if (list.Count > 0) Send(list);
        }

        // ---------- Audio ----------
        static IAudioEndpointVolume Endpoint()
        {
            var en = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
            IMMDevice dev;
            Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));
            Guid iid = typeof(IAudioEndpointVolume).GUID;
            object o;
            Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o));
            return (IAudioEndpointVolume)o;
        }

        static void SetVolume(int level)
        {
            if (level < 0 || level > 100) throw new Exception("Volumen fuera de rango");
            var ep = Endpoint();
            Guid ctx = Guid.Empty;
            Marshal.ThrowExceptionForHR(ep.SetMasterVolumeLevelScalar(level / 100f, ref ctx));
            if (level > 0) ep.SetMute(false, ref ctx);
        }

        static int GetVolume()
        {
            float v;
            Marshal.ThrowExceptionForHR(Endpoint().GetMasterVolumeLevelScalar(out v));
            return (int)Math.Round(v * 100);
        }

        // ---------- Pantalla ----------
        static string Screenshot(string path)
        {
            Rectangle r = SystemInformation.VirtualScreen;
            using (var bmp = new Bitmap(r.Width, r.Height, PixelFormat.Format32bppArgb))
            {
                using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(r.Left, r.Top, 0, 0, r.Size);
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                bmp.Save(path, ImageFormat.Png);
            }
            return ToB64(path);
        }

        // ---------- Iconos (archivos, accesos directos y apps de shell:AppsFolder) ----------
        static string IconPng(string parsingName, int size)
        {
            if (size < 16 || size > 256) size = 96;
            IShellItemImageFactory f;
            Native.SHCreateItemFromParsingName(parsingName, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out f);
            IntPtr hbm;
            int hr = f.GetImage(new Native.SIZE { cx = size, cy = size }, 0x4 /* ICONONLY */ | 0x1 /* BIGGERSIZEOK */, out hbm);
            Marshal.ReleaseComObject(f);
            if (hr != 0 || hbm == IntPtr.Zero) throw new Exception("Sin icono");
            try
            {
                var bm = new Native.BITMAP();
                Native.GetObject(hbm, Marshal.SizeOf(typeof(Native.BITMAP)), ref bm);
                Bitmap result;
                if (bm.bmBitsPixel == 32 && bm.bmBits != IntPtr.Zero)
                {
                    int h = Math.Abs(bm.bmHeight);
                    using (var raw = new Bitmap(bm.bmWidth, h, bm.bmWidthBytes, PixelFormat.Format32bppPArgb, bm.bmBits))
                    {
                        result = new Bitmap(bm.bmWidth, h, PixelFormat.Format32bppArgb);
                        using (var g = Graphics.FromImage(result)) g.DrawImage(raw, 0, 0, bm.bmWidth, h);
                    }
                    if (bm.bmHeight > 0) result.RotateFlip(RotateFlipType.RotateNoneFlipY);
                }
                else result = Image.FromHbitmap(hbm);
                using (result)
                using (var ms = new MemoryStream())
                {
                    result.Save(ms, ImageFormat.Png);
                    return Convert.ToBase64String(ms.ToArray());
                }
            }
            finally { Native.DeleteObject(hbm); }
        }

        // ---------- Apertura de rutas configuradas por el propietario del PC ----------
        static string Open(string target, string args)
        {
            var psi = new ProcessStartInfo(target) { UseShellExecute = true };
            if (!string.IsNullOrEmpty(args)) psi.Arguments = args;
            try { psi.WorkingDirectory = Path.GetDirectoryName(target) ?? ""; } catch { }
            using (Process.Start(psi)) { }
            return "";
        }

        static string Focus(string title)
        {
            IntPtr h = Native.FindWindow(null, title);
            if (h == IntPtr.Zero) return "0";
            if (Native.IsIconic(h)) Native.ShowWindow(h, 9 /* SW_RESTORE */);
            Native.SetForegroundWindow(h);
            return "1";
        }

        // ---------- Diálogos de archivo ----------
        static string Pick(string kind, string initial)
        {
            Ui.TopMost = true;
            try
            {
                if (kind == "folder")
                {
                    using (var d = new FolderBrowserDialog { Description = "Selecciona una carpeta", ShowNewFolderButton = true })
                    {
                        if (Directory.Exists(initial)) d.SelectedPath = initial;
                        return d.ShowDialog(Ui) == DialogResult.OK ? d.SelectedPath : "";
                    }
                }
                using (var d = new OpenFileDialog { CheckFileExists = true, DereferenceLinks = false, Title = "Selecciona un archivo" })
                {
                    if (kind == "exe") { d.Title = "Selecciona un programa"; d.Filter = "Programas y accesos directos|*.exe;*.lnk;*.url;*.bat;*.cmd|Todos los archivos|*.*"; }
                    else d.Filter = "Todos los archivos|*.*";
                    if (Directory.Exists(initial)) d.InitialDirectory = initial;
                    return d.ShowDialog(Ui) == DialogResult.OK ? d.FileName : "";
                }
            }
            finally { Ui.TopMost = false; }
        }

        // ---------- Bandeja del sistema ----------
        static readonly Dictionary<string, ToolStripMenuItem> Checks = new Dictionary<string, ToolStripMenuItem>();

        static string SetupTray(string iconPath, string tooltip)
        {
            if (Tray != null) return "";
            var menu = new ContextMenuStrip();
            menu.Items.Add("Abrir Nico Deck", null, (s, e) => Event("tray", "open")).Font = new Font(menu.Font, FontStyle.Bold);
            menu.Items.Add("Vincular dispositivo", null, (s, e) => Event("tray", "pair"));
            menu.Items.Add(new ToolStripSeparator());
            var auto = new ToolStripMenuItem("Iniciar con Windows") { CheckOnClick = true };
            auto.Click += (s, e) => Event("tray", auto.Checked ? "autostartOn" : "autostartOff");
            menu.Items.Add(auto);
            Checks["autostart"] = auto;
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Salir de Nico Deck", null, (s, e) => Event("tray", "quit"));
            Tray = new NotifyIcon
            {
                Icon = File.Exists(iconPath) ? new Icon(iconPath) : SystemIcons.Application,
                Text = tooltip.Length > 63 ? tooltip.Substring(0, 63) : tooltip,
                ContextMenuStrip = menu,
                Visible = true,
            };
            Tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Event("tray", "open"); };
            Tray.BalloonTipClicked += (s, e) => Event("tray", "open");
            return "";
        }

        static string TrayCheck(string name, bool value)
        {
            ToolStripMenuItem item;
            if (Checks.TryGetValue(name, out item)) item.Checked = value;
            return "";
        }

        static string Notify(string title, string text)
        {
            if (Tray == null) return "";
            Tray.ShowBalloonTip(5000, title, text, ToolTipIcon.Info);
            return "";
        }
    }
}
