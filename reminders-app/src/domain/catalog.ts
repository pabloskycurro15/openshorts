import type { BuiltinCategoryId, CategoryId, CustomCategory, Priority } from './types';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  color: string;
  icon: string; // nombre de icono Ionicons
}

export const BUILTIN_CATEGORY_META: Record<BuiltinCategoryId, CategoryMeta> = {
  study: { id: 'study', label: 'Estudios', color: '#7FB2FF', icon: 'book-outline' },
  exam: { id: 'exam', label: 'Exámenes', color: '#FF6B6B', icon: 'school-outline' },
  homework: { id: 'homework', label: 'Deberes', color: '#FFB648', icon: 'create-outline' },
  appointment: { id: 'appointment', label: 'Citas', color: '#5CF2D6', icon: 'people-outline' },
  event: { id: 'event', label: 'Eventos', color: '#FF7AB6', icon: 'sparkles-outline' },
  habit: { id: 'habit', label: 'Hábitos', color: '#34E89E', icon: 'leaf-outline' },
  daily: { id: 'daily', label: 'Tareas diarias', color: '#B8F35A', icon: 'sunny-outline' },
  other: { id: 'other', label: 'General', color: '#8FA3B8', icon: 'bookmark-outline' },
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
  low: { label: 'Baja', color: '#6F8297', rank: 0 },
  medium: { label: 'Media', color: '#5CF2D6', rank: 1 },
  high: { label: 'Alta', color: '#FFB648', rank: 2 },
  urgent: { label: 'Urgente', color: '#FF5C5C', rank: 3 },
};
