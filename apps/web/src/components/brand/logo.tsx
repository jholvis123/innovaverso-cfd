/** Logotipo oficial de INNOVA VERSO. No se modifica: solo cambian sus dos tintas según el fondo. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg role="img" aria-label="INNOVA VERSO" viewBox="34 35 1186 179" className={className}>
      <g transform="translate(-3 -1) scale(.25)">
        <g className="fill-(--logo-1)">
          <path d="M151 451L151 246L249 148L527 148L488 225L281 225L228 278L228 398Z" />
          <path d="M849 549L849 754L751 852L473 852L512 775L719 775L772 722L772 602Z" />
          <path d="M359 266L473 266L435 341L321 341Z" />
          <path d="M310 375L432 375L548 618L485 747Z" />
        </g>
        <path className="fill-(--logo-2)" d="M507 466L614 242L758 242L575 606Z" />
      </g>
      <g transform="translate(249 78) scale(.8948)">
        <g className="fill-(--logo-1)">
          <path d="M0 0H21V100H0Z" />
          <path transform="translate(37)" d="M0 0H22L70 65V0H91V100H69L21 35V100H0Z" />
          <path transform="translate(140)" d="M0 0H22L70 65V0H91V100H69L21 35V100H0Z" />
          <path
            transform="translate(243)"
            d="M42 -1H58C86 -1 100 15 100 43V57C100 85 86 101 58 101H42C14 101 0 85 0 57V43C0 15 14 -1 42 -1ZM43 19C28 19 22 26 22 43V57C22 74 28 81 43 81H57C72 81 78 74 78 57V43C78 26 72 19 57 19Z"
          />
          <path transform="translate(350)" d="M0 0H24L52 75L80 0H104L64 100H40Z" />
          <path transform="translate(444)" d="M0 100L40 0H64L104 100H81L73 79H31L23 100ZM38 60H66L52 23Z" />
        </g>
        <g className="fill-(--logo-2)">
          <path transform="translate(591)" d="M0 0H24L52 75L80 0H104L64 100H40Z" />
          <path transform="translate(702)" d="M0 0H79L71 19H21V41H70V59H21V81H79L71 100H0Z" />
          <path
            transform="translate(791)"
            d="M0 0H53Q87 0 87 32Q87 56 67 63L92 100H66L44 66H21V100H0ZM21 19V47H51Q65 47 65 33Q65 19 51 19Z"
          />
          <path
            transform="translate(890)"
            d="M84 30H63C62 21 57 18 45 18H37C27 18 23 21 23 28C23 34 27 36 34 37L60 41C77 44 85 53 85 70C85 91 73 101 49 101H36C12 101 0 91 0 70H21Q22 82 37 82H49C59 82 63 79 63 72C63 66 59 63 51 62L25 58Q1 54 1 30Q1 -1 36 -1H46Q83 -1 84 30Z"
          />
          <path
            transform="translate(984)"
            d="M42 -1H58C86 -1 100 15 100 43V57C100 85 86 101 58 101H42C14 101 0 85 0 57V43C0 15 14 -1 42 -1ZM43 19C28 19 22 26 22 43V57C22 74 28 81 43 81H57C72 81 78 74 78 57V43C78 26 72 19 57 19Z"
          />
        </g>
      </g>
    </svg>
  );
}
