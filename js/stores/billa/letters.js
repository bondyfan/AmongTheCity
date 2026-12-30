// The Czech header has ~3.34 cap heights of ink, with a .29 stem and .26 foot.
// A 100 unit construction for both the cast letters and the print, y down.
// Each first loop goes clockwise, the counters go the other way.
const foot = x => [[x,0],[x+29,0],[x+29,74],[x+49,74],[x+49,100],[x,100]];
const eye = (x,y) => [[29,y],[29,y+12],[x,y+12],[x+4,y+10],[x+6,y+6],[x+4,y+2],[x,y]];
export const WIDTH = 334;
export const letters = [
  [[[0,0],[41,0],[52,1],[62,4],[69,10],[74,18],[75,28],[73,39],[68,50],
    [74,57],[77,65],[77,76],[74,85],[68,93],[60,98],[50,100],[0,100]],eye(41,25),eye(42,62)],
  [[[90,0],[119,0],[119,100],[90,100]]],
  [foot(137)], [foot(198)],
  [[[255,100],[276,0],[312,0],[334,100],[304,100],[302,86],[287,86],[285,100]],
    [[288,67],[301,67],[296,39],[293,39]]],
];

export function word(g,x,y,h,ink='#ffda19') {
  g.save();
  g.translate(x-h*WIDTH/200,y-h/2); g.scale(h/100,h/100);
  g.fillStyle=ink;
  g.beginPath();
  for(const glyph of letters) for(const [first,...points] of glyph) {
    g.moveTo(...first);
    for(const p of points)g.lineTo(...p);
    g.closePath();
  }
  g.fill();
  g.restore();
}
