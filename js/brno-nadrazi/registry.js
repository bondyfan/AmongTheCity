import { buildBrno, stationSolids } from './hall.js';
import { buildGrounds, paving } from './grounds.js';

function replace(id, x, z, area, kind='roof') {
  return {id:'brno-hn-'+id,at:[x,z],area,r:1.6,tol:.08,region:'brno',kind,hide:true};
}
export const brnoModels=[
  {id:'brno-hn',at:[61399.31,93502.42],area:4993.85,r:2,tol:.06,kind:'train_station',
    region:'brno',top:23.7,reach:3.5,build:buildBrno,solids:stationSolids,grounds:buildGrounds,paving},
  replace('vchod',61360.4,93507.45,72.87),
  replace('tram-jih',61382.82,93479.23,44.53),
  replace('tram-stred',61376.23,93467.4,71.12),
  replace('tram-sever',61369.21,93455.58,47.66),
  replace('1',61362.44,93550.6,1795.93),
  replace('2',61343.53,93581.6,1716),
  replace('3',61354.41,93595.13,1608.05),
  replace('4',61363.84,93608.09,1362.46),
  replace('5',61189.43,93668.38,858.36),
  replace('6',61176.8,93663.81,855.23),
  replace('5-6',61204.6,93606.27,44.29),
  replace('spojka',61320.38,93566.43,97.8),
  // Three waiting islands, two small structures on each.
  ...[[61319.09,93483.57,14.13],[61346.52,93467.34,14.44],[61326.97,93496.56,22.26],
    [61354.5,93480.4,21.38],[61334.67,93509.44,10.83],[61362.03,93493.46,12.77]]
    .map(([x,z,a],i)=>replace('pristresek-'+i,x,z,a,'commercial')),
];
