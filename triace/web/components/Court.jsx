// The hard court behind the home page title, branded like a tournament court:
// both logos on the back wall, the names on the net and on the ground.
import React from "react";

export default function Court() {
  return (
    <svg className="court-art" viewBox="0 0 800 500" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
      <g transform="translate(0 80)">
      <path fill="#081d3d" d="M150 -76h560V97H150z" />
      <path fill="#d9f24b" d="M150 -80h560v5H150z" />
      <rect x="176" y="-64" width="240" height="150" rx="6" fill="#fff" />
      <svg x="176" y="-61" width="240" height="144" viewBox="340 50 856 870" preserveAspectRatio="xMidYMid meet">
        <image href="/triace-logo.png" width="1536" height="1024" />
      </svg>
      <rect x="444" y="-64" width="240" height="150" rx="6" fill="#0c1828" stroke="#f0a51f" strokeWidth="2.5" />
      <image href="/pprc-logo.webp" x="473" y="-62" width="182" height="146" />
      <path fill="#4f8a3c" d="M150 96h560l330 324H-180z" />
      <path fill="#5b9845" d="M150 96h560l34 33H111z" />
      <path fill="#2767b5" d="M262 124h330l208 296H40z" />
      <g fill="none" stroke="#fff" strokeWidth="5" strokeLinejoin="round">
        <path d="M262 124h330M262 124 40 420M592 124l208 296M299 124 132 420M555 124l157 296" />
        <path d="M273 176h312M425 176v178M184 330h479" strokeWidth="6" />
      </g>
      <g className="court-names" fill="#fff" textAnchor="middle">
        <text transform="matrix(1 0 0 .55 424 392)" fontSize="86" opacity=".92">PPRC</text>
      </g>
      <path fill="#0b2244" opacity=".35" d="M168 262l514 0 22 14H146z" />
      <path fill="#0b2244" opacity=".82" d="M150 206h540v56H150z" />
      <path
        d="M170 206v56M190 206v56M210 206v56M230 206v56M250 206v56M270 206v56M290 206v56M310 206v56M330 206v56M350 206v56M370 206v56M390 206v56M410 206v56M430 206v56M450 206v56M470 206v56M490 206v56M510 206v56M530 206v56M550 206v56M570 206v56M590 206v56M610 206v56M630 206v56M650 206v56M670 206v56M150 220h540M150 234h540M150 248h540"
        stroke="#7fa8d8"
        opacity=".35"
      />
      <path fill="#fff" d="M146 198q274 12 548 0v9q-274 12-548 0zM415 206h10v56h-10z" />
      <g className="court-names" fill="#fff" textAnchor="middle" fontSize="27">
        <text x="282" y="245">TRIACE</text>
        <text x="558" y="245">TRIACE</text>
      </g>
      <path fill="#12233c" d="M140 192h9v78h-9zM691 192h9v78h-9z" />
      <g transform="translate(70 16)">
      <ellipse cx="600" cy="372" rx="46" ry="11" fill="#0b2244" opacity=".45" />
      <circle cx="560" cy="306" r="44" fill="#d9f24b" />
      <path d="M560 350a44 44 0 0 0 38-66 60 60 0 0 1-76 44 44 44 0 0 0 38 22z" fill="#a9c21a" />
      <path
        d="M526 278c22 4 38 22 38 44 0 10-3 19-8 27M580 267c-8 14-4 32 23 34"
        fill="none"
        stroke="#fff"
        strokeWidth="5"
        strokeLinecap="round"
      />
      </g>
      </g>
    </svg>
  );
}
