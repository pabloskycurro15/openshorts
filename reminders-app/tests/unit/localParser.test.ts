import { parseLocalCreate, parseWhenLocally } from '../../src/ai/localParser';

// Martes 8 de diciembre de 2026, 10:00
const NOW = new Date(2026, 11, 8, 10, 0);

function create(text: string) {
  const c = parseLocalCreate(text, NOW);
  if (!c || c.type !== 'create') throw new Error(`no es create: ${JSON.stringify(c)}`);
  return c;
}

describe('intérprete local de creación (sin IA)', () => {
  test('fecha relativa y hora exacta', () => {
    const c = create('Recuérdame mañana a las 18:00 llamar a mamá');
    expect(c.draft).toMatchObject({ title: 'Llamar a mamá', date: '2026-12-09', time: '18:00' });
    expect(c.missing).toEqual([]);
    expect(c.timeOptions).toEqual([]);
  });

  test('hora ambigua ofrece mañana/tarde', () => {
    const c = create('recuérdame estudiar inglés el viernes a las 6');
    expect(c.draft).toMatchObject({ title: 'Estudiar inglés', date: '2026-12-11', time: '06:00', category: 'study' });
    expect(c.timeOptions).toEqual(['06:00', '18:00']);
  });

  test('"de la tarde", "y media", prioridad y categoría', () => {
    const c = create('Apunta examen de historia el jueves a las 5 y media de la tarde, urgente');
    expect(c.draft).toMatchObject({ title: 'Examen de historia', date: '2026-12-10', time: '17:30', priority: 'urgent', category: 'exam' });
  });

  test('"de la mañana" no se confunde con mañana (día)', () => {
    const c = create('Recuérdame el lunes a las 9 de la mañana ir al médico');
    expect(c.draft).toMatchObject({ title: 'Ir al médico', date: '2026-12-14', time: '09:00', category: 'appointment' });
    expect(c.timeOptions).toEqual([]);
  });

  test('día y mes', () => {
    const c = create('Añade dentista el 15 de enero a las 10:15');
    expect(c.draft).toMatchObject({ title: 'Dentista', date: '2027-01-15', time: '10:15' });
  });

  test('semanal con varios días', () => {
    const c = create('Recuérdame ir al gimnasio todos los lunes y miércoles a las 19:00');
    expect(c.draft.title).toBe('Ir al gimnasio');
    expect(c.draft.recurrence).toMatchObject({ freq: 'weekly', interval: 1, weekdays: [1, 3] });
    expect(c.draft.time).toBe('19:00');
    expect(c.draft.date).toBe('2026-12-08'); // hoy, porque las 19:00 aún no han pasado
  });

  test('diario', () => {
    const c = create('recuérdame tomar la pastilla todos los días a las 8:00');
    expect(c.draft).toMatchObject({ title: 'Tomar la pastilla', time: '08:00' });
    expect(c.draft.recurrence.freq).toBe('daily');
  });

  test('"que tengo que" se elimina del título', () => {
    const c = create('Recuérdame que tengo que comprar pan hoy a las 20:00');
    expect(c.draft).toMatchObject({ title: 'Comprar pan', date: '2026-12-08', time: '20:00' });
  });

  test('sin fecha ni hora: no inventa, las marca como pendientes', () => {
    const c = create('Recuérdame llamar a Lucía');
    expect(c.draft.title).toBe('Llamar a Lucía');
    expect(c.missing).toEqual(['date', 'time']);
  });

  test('"tengo un…" también crea', () => {
    const c = create('Tengo un examen de matemáticas el próximo viernes a las 9:00');
    expect(c.draft).toMatchObject({ title: 'Examen de matemáticas', date: '2026-12-11', time: '09:00', category: 'exam' });
    expect(parseLocalCreate('Tengo frío', NOW)).toBeNull();
  });

  test('no es una orden de crear', () => {
    expect(parseLocalCreate('¿Qué tengo hoy?', NOW)).toBeNull();
    expect(parseLocalCreate('Marca como hecha la compra', NOW)).toBeNull();
  });

  test('respuesta a una aclaración', () => {
    expect(parseWhenLocally('pasado mañana a las 17:00', NOW)).toEqual({ date: '2026-12-10', time: { time: '17:00', ambiguous: false } });
    expect(parseWhenLocally('el 3/1', NOW).date).toBe('2027-01-03');
  });
});
