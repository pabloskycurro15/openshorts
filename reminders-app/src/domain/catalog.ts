import type { BuiltinCategoryId, CategoryId, CustomCategory, Priority } from './types';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  color: string;
  icon: string; // nombre de icono Ionicons
}

export const BUILTIN_CATEGORY_META: Record<BuiltinCategoryId, CategoryMeta> = {
  study: { id: 'study', label: 'Estudios', color: '#6366F1', icon: 'book-outline' },
  exam: { id: 'exam', label: 'Exámenes', color: '#EF4444', icon: 'school-outline' },
  homework: { id: 'homework', label: 'Deberes', color: '#F59E0B', icon: 'create-outline' },
  appointment: { id: 'appointment', label: 'Citas', color: '#14B8A6', icon: 'people-outline' },
  event: { id: 'event', label: 'Eventos', color: '#EC4899', icon: 'sparkles-outline' },
  habit: { id: 'habit', label: 'Hábitos', color: '#22C55E', icon: 'leaf-outline' },
  daily: { id: 'daily', label: 'Tareas diarias', color: '#0EA5E9', icon: 'sunny-outline' },
  other: { id: 'other', label: 'General', color: '#94A3B8', icon: 'bookmark-outline' },
};

export function categoryMeta(id: CategoryId, custom: CustomCategory[] = []): CategoryMeta {
  if (id.startsWith('custom:')) {
    const c = custom.find((x) => x.id === id);
    return c
      ? { id: c.id, label: c.name, color: c.color, icon: 'pricetag-outline' }
      : { ...BUILTIN_CATEGORY_META.other, id };
  }
  return BUILTIN_CATEGORY_META[id as BuiltinCategoryId] ?? BUILTIN_CATEGORY_META.other;
}

export const PRIORITY_META: Record<Priority, { label: string; color: string; rank: number }> = {
  low: { label: 'Baja', color: '#64748B', rank: 0 },
  medium: { label: 'Media', color: '#0EA5E9', rank: 1 },
  high: { label: 'Alta', color: '#F59E0B', rank: 2 },
  urgent: { label: 'Urgente', color: '#EF4444', rank: 3 },
};
