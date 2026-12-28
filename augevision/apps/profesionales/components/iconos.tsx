const T: Record<string, React.ReactNode> = {
  panel: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  pacientes: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.4-4 3-6 6.500-6s6.100 2 6.500 6M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c2.100.8 3.300 2.600 3.500 5.500" /></>,
  tratamientos: <><path d="M4 4.500h16M4 12h9M4 19.500h6" /><circle cx="17.500" cy="16" r="4" /><path d="m16 16 1.200 1.200L19.300 15" /></>,
  videos: <><circle cx="12" cy="12" r="9" /><path d="M10 8.500v7l5.500-3.500Z" /></>,
  equipo: <><path d="M12 3 4.500 6v5.500c0 4.500 3 7.700 7.500 9.500 4.500-1.800 7.500-5 7.500-9.500V6Z" /><path d="m9 12 2.200 2.200L15.200 10" /></>,
  registro: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5.200l3.300 2" /></>,
  privacidad: <><rect x="5" y="10.500" width="14" height="10" rx="2.500" /><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3M12 14.500v2.500" /></>,
  cuenta: <><circle cx="12" cy="8" r="4" /><path d="M4.500 20.500c.7-4.200 3.400-6 7.500-6s6.800 1.800 7.500 6" /></>,
  buscar: <><circle cx="10.500" cy="10.500" r="6.500" /><path d="m20 20-4.800-4.800" /></>,
  mas: <path d="M12 5v14M5 12h14" />, cerrar: <path d="m6 6 12 12M18 6 6 18" />, salir: <path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9" />,
  arriba: <path d="m6 14 6-6 6 6" />, abajo: <path d="m6 10 6 6 6-6" />, subir: <><path d="M12 16V4.500M7 9l5-5 5 5M4.500 15v4.500h15V15" /></>,
};
export type NombreIcono = keyof typeof T;
export const Icono = ({ n }: { n: string }) => (
  <svg className="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{T[n]}</svg>
);
