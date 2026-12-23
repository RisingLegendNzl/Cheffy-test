// web/src/prep/brand.jsx
// Cheffy's logo, name and character. All drawn shapes, so they stay sharp at any size.
import React from 'react';

const NAVY = '#1f3552', CREAM = '#f7f0df', RED = '#c8382c';

/** The logo: a chef's hat racked on a dumbbell. */
export const LogoMark = ({ size = 42, ink = NAVY, cloth = CREAM, accent = RED, ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" {...rest}>
    <circle cx="37" cy="40" r="19" fill={ink} />
    <circle cx="60" cy="29" r="23" fill={ink} />
    <circle cx="83" cy="40" r="19" fill={ink} />
    <path d="M33 40H87V74Q87 78 83 78H37Q33 78 33 74Z" fill={ink} />
    <rect x="31" y="78" width="58" height="5.5" rx="0" fill={cloth} />
    <rect x="28" y="88" width="64" height="12" rx="0" fill={accent} />
    <rect x="18" y="74" width="14" height="40" rx="5.5" fill={accent} />
    <rect x="88" y="74" width="14" height="40" rx="5.5" fill={accent} />
    <rect x="5" y="82" width="10.5" height="24" rx="4.8" fill={accent} />
    <rect x="104.5" y="82" width="10.5" height="24" rx="4.8" fill={accent} />
    <path d="M47 76V62M60 76V56M73 76V62" fill="none" stroke={cloth} strokeWidth="4.6" strokeLinecap="round" />
  </svg>
);

/** The name "Cheffy" in the slab lettering of the banner. */
export const Wordmark = ({ height = 34, color = NAVY, ...rest }) => (
  <svg height={height} viewBox="22 -795 3194 1040" role="img" aria-label="Cheffy" {...rest}>
    <path fill={color} d="M332 15Q248 15 177.5 -25.5Q107 -66 64.5 -147.5Q22 -229 22 -351Q22 -468 63 -552Q104 -636 179 -680.5Q254 -725 357 -725Q413 -725 469 -711.5Q525 -698 591 -671L580 -468H460L429 -579L463 -549Q434 -560 410.5 -565Q387 -570 366 -570Q321 -570 294 -547Q267 -524 254.5 -480.5Q242 -437 242 -375Q242 -296 259.5 -245.5Q277 -195 309 -171.5Q341 -148 383 -148Q415 -148 452 -161.5Q489 -175 529 -202L602 -86Q536 -35 467 -10Q398 15 332 15ZM645 0V-100L722 -130L700 -103V-675L722 -645L645 -675V-775L900 -785V-453L855 -461Q902 -508 955.5 -531.5Q1009 -555 1058 -555Q1103 -555 1140 -535.5Q1177 -516 1198.5 -477Q1220 -438 1220 -380V-103L1204 -129L1275 -100V0H975V-100L1041 -127L1020 -99V-337Q1020 -372 1005 -388.5Q990 -405 967 -405Q950 -405 929 -395.5Q908 -386 887 -368L900 -395V-99L884 -126L945 -100V0ZM1565 15Q1487 15 1428.5 -16Q1370 -47 1338 -108Q1306 -169 1306 -259Q1306 -352 1340.5 -418Q1375 -484 1438 -519.5Q1501 -555 1588 -555Q1673 -555 1725.5 -523Q1778 -491 1802 -436Q1826 -381 1826 -312Q1826 -290 1824 -267.5Q1822 -245 1817 -222H1471V-325H1651L1620 -303Q1621 -341 1617 -366Q1613 -391 1602.5 -403Q1592 -415 1571 -415Q1544 -415 1531.5 -396.5Q1519 -378 1515 -349.5Q1511 -321 1511 -290Q1511 -248 1518 -211.5Q1525 -175 1547 -152.5Q1569 -130 1613 -130Q1642 -130 1677.5 -140.5Q1713 -151 1752 -171L1817 -68Q1756 -26 1692 -5.5Q1628 15 1565 15ZM1882 0V-100L1953 -128L1937 -109V-424L1953 -405H1877V-510L1958 -540L1937 -513V-546Q1937 -631 1973.5 -682.5Q2010 -734 2073.5 -757.5Q2137 -781 2217 -781Q2284 -781 2356.5 -767Q2429 -753 2502 -729L2396 -622Q2353 -631 2313 -637Q2273 -643 2241 -643Q2192 -643 2164.5 -624Q2137 -605 2137 -554V-513L2113 -535H2393V-405H2120L2137 -424V-110L2121 -128L2192 -100V0ZM2240 0V-100L2311 -128L2295 -109V-558Q2295 -679 2361 -737Q2427 -795 2538 -795Q2570 -795 2602 -790Q2634 -785 2671 -775L2644 -644Q2628 -649 2610 -652.5Q2592 -656 2575 -656Q2543 -656 2519 -638.5Q2495 -621 2495 -574V-513L2471 -535H2605L2602 -405H2478L2495 -424V-110L2479 -128L2560 -100V0ZM2632 236 2649 96Q2669 99 2686.5 100.5Q2704 102 2718 102Q2756 102 2781 89.5Q2806 77 2825.5 48.5Q2845 20 2865 -29L2857 35L2660 -433L2675 -418L2624 -435V-535L2902 -545V-445L2852 -424L2860 -439L2965 -114L2917 -125L3000 -435L3008 -417L2958 -435V-535L3216 -545V-445L3160 -422L3184 -437L3030 -5Q3007 59 2978.5 106Q2950 153 2914.5 184Q2879 215 2833 230Q2787 245 2730 245Q2685 245 2632 236Z" />
  </svg>
);

const Lifting = ({ ink, cloth, accent, blush }) => (
  <>
    <path d="M44 99L20 97" fill="none" stroke={ink} strokeWidth="23.5" strokeLinecap="round" />
    <ellipse cx="30.5" cy="90" rx="12.85" ry="12.65" fill={ink} />
    <g className="curl-l">
      <path d="M17.5 95L14.5 72" fill="none" stroke={ink} strokeWidth="22.0" strokeLinecap="round" />
      <circle cx="14.5" cy="65" r="13.55" fill={ink} />
      <rect x="1.5" y="58" width="27" height="6.5" rx="3" fill={ink} />
      <rect x="-3.5" y="49.5" width="8" height="23.5" rx="3.4" fill={accent} stroke={ink} strokeWidth="3" />
      <rect x="25" y="49.5" width="8" height="23.5" rx="3.4" fill={accent} stroke={ink} strokeWidth="3" />
      <path d="M17.5 95L14.5 72" fill="none" stroke={cloth} strokeWidth="13.5" strokeLinecap="round" />
      <circle cx="14.5" cy="65" r="9.3" fill={cloth} />
      <circle cx="14.5" cy="65" r="13.3" fill={ink} />
      <circle cx="14.5" cy="65" r="9.3" fill={cloth} />
      <path d="M10.5 61.500V68M14.5 61.500V68.500M18.5 61.500V68" fill="none" stroke={ink} strokeWidth="2.3" strokeLinecap="round" />
    </g>
    <path d="M44 99L20 97" fill="none" stroke={cloth} strokeWidth="15" strokeLinecap="round" />
    <ellipse cx="30.5" cy="90" rx="8.6" ry="8.4" fill={cloth} />
    <g transform="translate(120 0) scale(-1 1)">
      <path d="M44 99L20 97" fill="none" stroke={ink} strokeWidth="23.5" strokeLinecap="round" />
      <ellipse cx="30.5" cy="90" rx="12.85" ry="12.65" fill={ink} />
      <g className="curl-r">
        <path d="M17.5 95L14.5 72" fill="none" stroke={ink} strokeWidth="22.0" strokeLinecap="round" />
        <circle cx="14.5" cy="65" r="13.55" fill={ink} />
        <rect x="1.5" y="58" width="27" height="6.5" rx="3" fill={ink} />
        <rect x="-3.5" y="49.5" width="8" height="23.5" rx="3.4" fill={accent} stroke={ink} strokeWidth="3" />
        <rect x="25" y="49.5" width="8" height="23.5" rx="3.4" fill={accent} stroke={ink} strokeWidth="3" />
        <path d="M17.5 95L14.5 72" fill="none" stroke={cloth} strokeWidth="13.5" strokeLinecap="round" />
        <circle cx="14.5" cy="65" r="9.3" fill={cloth} />
        <circle cx="14.5" cy="65" r="13.3" fill={ink} />
        <circle cx="14.5" cy="65" r="9.3" fill={cloth} />
        <path d="M10.5 61.500V68M14.5 61.500V68.500M18.5 61.500V68" fill="none" stroke={ink} strokeWidth="2.3" strokeLinecap="round" />
      </g>
      <path d="M44 99L20 97" fill="none" stroke={cloth} strokeWidth="15" strokeLinecap="round" />
      <ellipse cx="30.5" cy="90" rx="8.6" ry="8.4" fill={cloth} />
    </g>
    <circle cx="41" cy="36" r="19.75" fill={ink} />
    <circle cx="60" cy="27" r="22.25" fill={ink} />
    <circle cx="79" cy="36" r="19.75" fill={ink} />
    <rect x="36.75" y="32.75" width="46.5" height="80.5" rx="13.25" fill={ink} />
    <circle cx="41" cy="36" r="15.5" fill={cloth} />
    <circle cx="60" cy="27" r="18.0" fill={cloth} />
    <circle cx="79" cy="36" r="15.5" fill={cloth} />
    <rect x="41.0" y="37.0" width="38" height="72" rx="9.0" fill={cloth} />
    <rect x="41" y="57" width="38" height="11.5" rx="0" fill={accent} />
    <path d="M41 57H79M41 68.500H79" fill="none" stroke={ink} strokeWidth="3.4" />
    <path d="M51.5 55V45.500M60 55V41.500M68.5 55V45.5" fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
    <ellipse cx="46.2" cy="88" rx="3.6" ry="2.6" fill={blush} />
    <ellipse cx="73.8" cy="88" rx="3.6" ry="2.6" fill={blush} />
    <circle cx="52" cy="80" r="3.7" fill={ink} />
    <circle cx="68" cy="80" r="3.7" fill={ink} />
    <path d="M52 89Q60 100 68 89Z" fill={ink} stroke={ink} strokeWidth="2.8" strokeLinejoin="round" />
  </>
);

const Standing = ({ ink, cloth, accent, blush }) => (
  <>
    <path d="M44 99L20 97" fill="none" stroke={ink} strokeWidth="23.5" strokeLinecap="round" />
    <ellipse cx="30.5" cy="90" rx="12.85" ry="12.65" fill={ink} />
    <g transform="translate(120 0) scale(-1 1)">
      <path d="M44 99L20 97" fill="none" stroke={ink} strokeWidth="23.5" strokeLinecap="round" />
      <ellipse cx="30.5" cy="90" rx="12.85" ry="12.65" fill={ink} />
    </g>
    <path d="M17.5 95L14.5 72" fill="none" stroke={ink} strokeWidth="22.0" strokeLinecap="round" />
    <circle cx="14.5" cy="65" r="13.55" fill={ink} />
    <g transform="translate(120 0) scale(-1 1)">
      <path d="M17.5 95L14.5 72" fill="none" stroke={ink} strokeWidth="22.0" strokeLinecap="round" />
      <circle cx="14.5" cy="65" r="13.55" fill={ink} />
    </g>
    <path d="M17.5 95L14.5 72" fill="none" stroke={cloth} strokeWidth="13.5" strokeLinecap="round" />
    <circle cx="14.5" cy="65" r="9.3" fill={cloth} />
    <g transform="translate(120 0) scale(-1 1)">
      <path d="M17.5 95L14.5 72" fill="none" stroke={cloth} strokeWidth="13.5" strokeLinecap="round" />
      <circle cx="14.5" cy="65" r="9.3" fill={cloth} />
    </g>
    <path d="M44 99L20 97" fill="none" stroke={cloth} strokeWidth="15" strokeLinecap="round" />
    <ellipse cx="30.5" cy="90" rx="8.6" ry="8.4" fill={cloth} />
    <g transform="translate(120 0) scale(-1 1)">
      <path d="M44 99L20 97" fill="none" stroke={cloth} strokeWidth="15" strokeLinecap="round" />
      <ellipse cx="30.5" cy="90" rx="8.6" ry="8.4" fill={cloth} />
    </g>
    <path d="M9.5 64.500H18M10 69H17" fill="none" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
    <g transform="translate(120 0) scale(-1 1)">
      <path d="M9.5 64.500H18M10 69H17" fill="none" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
    </g>
    <circle cx="41" cy="36" r="19.75" fill={ink} />
    <circle cx="60" cy="27" r="22.25" fill={ink} />
    <circle cx="79" cy="36" r="19.75" fill={ink} />
    <rect x="36.75" y="32.75" width="46.5" height="80.5" rx="13.25" fill={ink} />
    <circle cx="41" cy="36" r="15.5" fill={cloth} />
    <circle cx="60" cy="27" r="18.0" fill={cloth} />
    <circle cx="79" cy="36" r="15.5" fill={cloth} />
    <rect x="41.0" y="37.0" width="38" height="72" rx="9.0" fill={cloth} />
    <rect x="41" y="57" width="38" height="11.5" rx="0" fill={accent} />
    <path d="M41 57H79M41 68.500H79" fill="none" stroke={ink} strokeWidth="3.4" />
    <path d="M51.5 55V45.500M60 55V41.500M68.5 55V45.5" fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
    <ellipse cx="46.2" cy="88" rx="3.6" ry="2.6" fill={blush} />
    <ellipse cx="73.8" cy="88" rx="3.6" ry="2.6" fill={blush} />
    <circle cx="52" cy="80" r="3.7" fill={ink} />
    <circle cx="68" cy="80" r="3.7" fill={ink} />
    <path d="M52 89Q60 100 68 89Z" fill={ink} stroke={ink} strokeWidth="2.8" strokeLinejoin="round" />
  </>
);

/**
 * Cheffy, the chef's hat with biceps. `lifting` puts a dumbbell in each hand and curls them.
 * `bare` returns only the shapes, for use inside another drawing.
 */
export const Cheffy = ({ lifting = false, size = 120, bare = false, label, ...rest }) => {
  const Pose = lifting ? Lifting : Standing;
  const shapes = <Pose ink={NAVY} cloth="#ffffff" accent="#c0342a" blush="#f0a08a" />;
  if (bare) return shapes;
  return (
    <svg width={size} height={size * 120 / 132} viewBox="-6 0 132 120" style={{ overflow: 'visible' }} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} {...rest}>
      {shapes}
    </svg>
  );
};

/** The woven label stitched on the apron: logo and name together. */
export const LogoLabel = ({ className = '' }) => (
  <span className={`ps-label ${className}`}>
    <LogoMark className="ps-label-mark" />
    <Wordmark className="ps-label-name" />
  </span>
);
