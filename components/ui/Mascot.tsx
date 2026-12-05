import Image from 'next/image';

/**
 * Мия — маскот трекера: маленький инвестор в мини-блейзере с монеткой.
 *
 * Имя, характер, правила использования — docs/mascot.md.
 * Пять поз на MVP: hello | explain | success | error | waiting.
 *
 * Props:
 *   pose     — какая из пяти иллюстраций;
 *   size     — высота в px (ширина считается по пропорции 1:1.1);
 *   decorative — true → aria-hidden, alt не нужен (гид рядом с текстом);
 *   alt      — осмысленный alt, если иллюстрация несёт смысл;
 *   className.
 */
export const MASCOT_NAME = 'Мия';

export type MascotPose = 'hello' | 'explain' | 'success' | 'error' | 'waiting';

export const MASCOT_POSES: MascotPose[] = ['hello', 'explain', 'success', 'error', 'waiting'];

const POSES_ALT: Record<MascotPose, string> = {
  hello: `${MASCOT_NAME} приветствует и держит монетку`,
  explain: `${MASCOT_NAME} показывает мини-график и объясняет`,
  success: `${MASCOT_NAME} радуется успеху со звёздочками`,
  error: `${MASCOT_NAME} озадачена: что-то пошло не так`,
  waiting: `${MASCOT_NAME} ждёт и смотрит на часы`,
};

export type MascotProps = {
  pose?: MascotPose;
  size?: number;
  decorative?: boolean;
  alt?: string;
  className?: string;
};

export function Mascot({ pose = 'hello', size = 120, decorative = false, alt, className }: MascotProps) {
  return (
    <Image
      src={`/mascot/mia-${pose}.svg`}
      alt={decorative ? '' : (alt ?? POSES_ALT[pose])}
      width={size}
      height={Math.round(size * 1.1)}
      aria-hidden={decorative || undefined}
      className={className}
      /* SVG уже «оптимален»: ресайз через Image не нужен, отдаём как есть. */
      unoptimized
      priority={false}
    />
  );
}
