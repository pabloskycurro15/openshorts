import { markDuplicates, parseCsvText, parseImport, parseLooseDateTime, rowErrors } from '../../src/domain/importer';

describe('importador', () => {
  test('CSV con ; comillas, fechas españolas y alias de cabecera', () => {
    const csv = 'Tarea;Fecha;Hora;Notas;Prioridad\n"Médico; revisión";15/01/2027;9:30;"Traer ""análisis""";alta\nComprar pan;2027-01-16;;;\n;2027-01-17;10:00;;';
    const r = parseImport('tareas.csv', csv, '09:00');
    expect(r.format).toBe('csv');
    expect(r.rows[0]).toMatchObject({ title: 'Médico; revisión', date: '2027-01-15', time: '09:30', notes: 'Traer "análisis"', priority: 'high' });
    expect(r.rows[1].warnings[0]).toMatch(/Sin hora/);
    expect(rowErrors(r.rows[2])).toContain('Falta el título');
  });

  test('CSV sin columna de título da un error claro', () => {
    expect(() => parseImport('x.csv', 'a,b\n1,2', '09:00')).toThrow(/título/);
  });

  test('JSON: lista, objeto con "items" y nombres en inglés', () => {
    const r = parseImport('x.json', JSON.stringify({ items: [{ title: 'Pagar', due: '2027-02-01T18:45:00' }, 'basura'] }), '09:00');
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ title: 'Pagar', date: '2027-02-01', time: '18:45' });
    expect(r.skipped).toBe(1);
  });

  test('ICS: eventos, todo el día, repetición semanal y cancelados', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Clase de inglés\\, nivel B2',
      'DTSTART:20270105T170000',
      'RRULE:FREQ=WEEKLY;BYDAY=TU,TH',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'SUMMARY:Cumpleaños',
      'DTSTART;VALUE=DATE:20270110',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'SUMMARY:Cancelado',
      'STATUS:CANCELLED',
      'DTSTART:20270111T100000',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const r = parseImport('cal.ics', ics, '08:00');
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ title: 'Clase de inglés, nivel B2', date: '2027-01-05', time: '17:00' });
    expect(r.rows[0].recurrence).toMatchObject({ freq: 'weekly', weekdays: [2, 4] });
    expect(r.rows[1]).toMatchObject({ date: '2027-01-10', time: '08:00' });
    expect(r.skipped).toBe(1);
  });

  test('detecta duplicados con lo existente y dentro del archivo', () => {
    const r = parseImport('x.csv', 'title,date\nDentista,2027-03-01\ndentista ,2027-03-01\nOtra,2027-03-02', '09:00');
    const marked = markDuplicates(r.rows, [{ title: 'Otra', date: '2027-03-02', startDate: '2027-03-02', time: '09:00' }]);
    expect(marked.map((x) => x.duplicate)).toEqual([false, true, true]);
    expect(marked.map((x) => x.selected)).toEqual([true, false, false]);
  });

  test('fechas y horas sueltas', () => {
    expect(parseLooseDateTime('3/4/27 7:05 pm')).toEqual({ date: '2027-04-03', time: '19:05' });
    expect(parseLooseDateTime('31/02/2027').date).toBeNull();
    expect(parseCsvText('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});
