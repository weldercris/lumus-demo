import { AlarmClock, Bell, Bot, CalendarDays, Compass, HouseHeart, LayoutDashboard, LockKeyhole, MapPin, MessagesSquare, Palette, Settings, Shapes, Sparkles, UserCog, Users, Zap } from 'lucide-react';
import { AREA_ICONS } from './areaIcons.js';

// Os do próprio app e os que podem ser escolhidos para uma área (areaIcons.js)
export const ICONS = { ...AREA_ICONS, hoje: LayoutDashboard, areas: Shapes, avisos: Bell, ajustes: Settings, marca: HouseHeart, novidades: Sparkles, escritorio: Bot, mensagens: MessagesSquare, seguranca: LockKeyhole, localizacao: MapPin, agenda: CalendarDays, automacoes: Zap, usuarios: UserCog, relogio: AlarmClock, tour: Compass, aparencia: Palette, casal: Users };
