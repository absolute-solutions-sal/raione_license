/** Slow-drifting brand light behind every page. Pure CSS; stops when reduced motion is requested. */
export function Aurora({ intense = false }: { intense?: boolean }) {
  return (
    <div className="aurora" aria-hidden>
      <div
        className="aurora-blob animate-float-slow"
        style={{
          width: intense ? '46rem' : '38rem',
          height: intense ? '46rem' : '38rem',
          left: '-12rem',
          top: '-14rem',
          background: 'radial-gradient(circle, #0394fd 0%, transparent 65%)',
        }}
      />
      <div
        className="aurora-blob animate-float-slower"
        style={{
          width: intense ? '42rem' : '34rem',
          height: intense ? '42rem' : '34rem',
          right: '-10rem',
          top: intense ? '20%' : '-8rem',
          background: 'radial-gradient(circle, #9c64fc 0%, transparent 65%)',
        }}
      />
      <div
        className="aurora-blob animate-float-slow"
        style={{
          width: '30rem',
          height: '30rem',
          left: '35%',
          bottom: '-16rem',
          opacity: intense ? 0.28 : 0.16,
          background: 'radial-gradient(circle, #5572fc 0%, transparent 65%)',
        }}
      />
    </div>
  );
}
