import React from 'react';

// The supplied wordmark remains intact. The layout masks only the large margins.
export function BrandLogo({decorative=false}){
  return <span className="wordmark-frame">
    <img className="wordmark-image" src="/images/solveraderma-logo.webp" alt={decorative?'':'Solvera Derma'} width={1600} height={1600}/>
  </span>;
}
