import { useEffect, useState } from 'react';

export function useKeyboardOffset(): number {
  const [desplazamiento, setDesplazamiento] = useState(0);

  useEffect(() => {
    const visor = window.visualViewport;
    if (!visor) {
      return undefined;
    }

    const actualizar = (): void => {
      const oculto = window.innerHeight - visor.height - visor.offsetTop;
      setDesplazamiento(Math.max(0, Math.round(oculto)));
    };

    actualizar();
    visor.addEventListener('resize', actualizar);
    visor.addEventListener('scroll', actualizar);
    window.addEventListener('resize', actualizar);

    return () => {
      visor.removeEventListener('resize', actualizar);
      visor.removeEventListener('scroll', actualizar);
      window.removeEventListener('resize', actualizar);
    };
  }, []);

  return desplazamiento;
}
