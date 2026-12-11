/** Carita del asistente con audífonos. Se pinta con el color del texto (blanco sobre el botón verde). */
export function IconoAsistente({ tamano = 30 }: { tamano?: number }) {
  return (
    <svg
      className="icono-asistente"
      width={tamano}
      height={tamano}
      viewBox="0 0 48 48"
      fill="none"
      role="img"
      aria-hidden="true"
    >
      <line x1="24" y1="4.5" x2="24" y2="11" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="24" cy="4.5" r="2.4" fill="currentColor" />
      <path d="M8.5 24a15.5 15.5 0 0 1 31 0" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="5.5" y="21" width="5" height="11" rx="2.5" fill="currentColor" />
      <rect x="37.5" y="21" width="5" height="11" rx="2.5" fill="currentColor" />
      <rect x="12" y="13" width="24" height="23" rx="8" fill="currentColor" />
      <circle cx="19.5" cy="23.5" r="2.6" className="icono-asistente-ojo" />
      <circle cx="28.5" cy="23.5" r="2.6" className="icono-asistente-ojo" />
      <path d="M19.5 29.5q4.5 3.6 9 0" className="icono-asistente-boca" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M40 32q0 6.5-8 7.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="30.5" cy="39.7" r="2" fill="currentColor" />
    </svg>
  );
}
