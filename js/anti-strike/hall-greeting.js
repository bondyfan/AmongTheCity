import { FRONT, HALL, STAFF, inLobby } from './hall-site.js';

export const greeting='v/anti_strike_foyer';

// Require a genuine new visit as well as a cooldown. Turning in the door,
// waiting in the same room and walking back from a round are not arrivals.
export function greeter(speak,clock=()=>performance.now()) {
  let visited=false,next=0,until=0;
  return (player,settings,blocked)=>{
    const {pos,y}=player,now=clock();
    const z=pos.z-HALL.z;
    if(z>FRONT+3 || Math.abs(pos.x-HALL.x)>17 || z<105)visited=false;
    if(!visited && !blocked && !player.inCar && inLobby(pos,y)) {
      visited=true;
      if(z>130 && now>=next) {
        next=now+45000;
        until=now+3600;
        const [u,v]=STAFF[0];
        if(settings.chatter!==false && settings.chatVoice!==false && settings.volume>0)
          speak(greeting,HALL.x+u,HALL.z+v,{vol:1.55,maxDist:28});
      }
    }
    return Math.max(0,until-now)/1000;
  };
}
