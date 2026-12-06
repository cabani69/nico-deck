import {
  Globe, Folder, FolderOpen, Calculator, Settings, Camera, Volume2, Volume1, VolumeX, Lock, Moon, Power,
  RotateCcw, Monitor, MonitorUp, Scissors, Activity, LayoutGrid, ArrowLeftRight, AppWindow, Gamepad2, Joystick,
  MessageCircle, Headphones, Mic, MicOff, Music, Play, Pause, SkipForward, SkipBack, Square, Mail, Calendar,
  FileText, Copy, ClipboardPaste, Undo2, Redo2, Save, Search, Terminal, Code, Keyboard, Type, Zap, Star, Heart,
  Home, Image, Video, Radio, Tv, Film, Coffee, Briefcase, Clock, Timer, Bell, Wifi, Bluetooth, Sun, Lightbulb,
  Printer, Download, Upload, Share2, Link, Trash2, Plus, Minus, Check, X, ChevronLeft, ChevronRight, ArrowLeft,
  Layers, Rocket, Flame, Trophy, Sword, Box, Package, ShoppingCart, CircleDot, Disc, Clapperboard, Cast, Gauge,
  Cpu, HardDrive, Bot, Sparkles, PenTool, Palette, Brush, Eye, EyeOff, Bookmark, Command, Hash, Smartphone, Tablet,
} from 'lucide';

type IconNode = [string, Record<string, string | number>][];

/** Iconos disponibles para los botones (Lucide, licencia ISC). */
export const ICONS: Record<string, IconNode> = {
  Globe, Folder, FolderOpen, Calculator, Settings, Camera, Volume2, Volume1, VolumeX, Lock, Moon, Power,
  RotateCcw, Monitor, MonitorUp, Scissors, Activity, LayoutGrid, ArrowLeftRight, AppWindow, Gamepad2, Joystick,
  MessageCircle, Headphones, Mic, MicOff, Music, Play, Pause, SkipForward, SkipBack, Square, Mail, Calendar,
  FileText, Copy, ClipboardPaste, Undo2, Redo2, Save, Search, Terminal, Code, Keyboard, Type, Zap, Star, Heart,
  Home, Image, Video, Radio, Tv, Film, Coffee, Briefcase, Clock, Timer, Bell, Wifi, Bluetooth, Sun, Lightbulb,
  Printer, Download, Upload, Share2, Link, Trash2, Plus, Minus, Check, X, ChevronLeft, ChevronRight, ArrowLeft,
  Layers, Rocket, Flame, Trophy, Sword, Box, Package, ShoppingCart, CircleDot, Disc, Clapperboard, Cast, Gauge,
  Cpu, HardDrive, Bot, Sparkles, PenTool, Palette, Brush, Eye, EyeOff, Bookmark, Command, Hash, Smartphone, Tablet,
} as unknown as Record<string, IconNode>;

export const ICON_NAMES = Object.keys(ICONS);

function esc(v: string | number): string {
  return String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
}

/** Devuelve el SVG del icono como cadena (los datos son estáticos, no provienen del usuario). */
export function iconSvg(name: string, size = 24, strokeWidth = 2): string {
  const node = ICONS[name] ?? ICONS.Square;
  const children = node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${children}</svg>`;
}
