import { distPointToSegment } from '../../js/geo.js';

// The 4 m survey probes are redundant on straight pavements. Keep the
// largest deviation below a decimetre, well within every safety margin.
export function compactWalk(points) {
  function simplify(first,last) {
    const a=points[first], b=points[last];
    let worst=.095, split=-1;
    for(let i=first+1;i<last;i++) {
      const d=distPointToSegment(...points[i],...a,...b);
      if(d>worst) {worst=d;split=i;}
    }
    if(split<0) return [a,b];
    const left=simplify(first,split);
    left.pop();
    return left.concat(simplify(split,last));
  }
  return simplify(0,points.length-1);
}
