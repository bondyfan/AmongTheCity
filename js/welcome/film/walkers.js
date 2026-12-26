import { avatar } from '../../characters/avatars.js';
import { makeHuman } from '../../characters/human.js';

// Use the very same motion bank, foot contacts and hand sockets as visitors
// in the gallery. Positions along each path are expressed in walked metres.
export function walkers(root, mobile) {
  const cast = [];
  function add(id, prop) {
    const av = avatar(id);
    if (!av) return () => {};
    const person = makeHuman(av, {prop, propTint:0xc46234},
      {near:true, sharp:!mobile && cast.length<2, seed:cast.length*.17});
    const phase = cast.length * 2.37;
    cast.push(person);
    person.group.userData.avatar = id;
    root.add(person.group);
    return (x,y,z,heading,speed,t) => {
      person.group.position.set(x,y,z);
      person.group.rotation.y = heading;
      person.walk(phase+speed*t*1.6,Math.min(1,speed/1.4),speed>2.8 ? 1 : 0,speed);
    };
  }
  function dispose() {
    for (const person of cast.splice(0)) person.dispose();
  }
  return {add,dispose};
}
