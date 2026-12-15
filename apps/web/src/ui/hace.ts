/** «hace 5 min», «hace 3 h», «hace 2 d». */
export function hace(fecha?: string | null): string {
  if (!fecha) return '';
  const ms = Date.now() - new Date(fecha).getTime();
  if (Number.isNaN(ms) || ms < 0) return 'ahora';
  const min = Math.round(ms / 60000);
  if (min < 60) return `hace ${Math.max(1, min)} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}
