export const lines = {
  win:'Ty jo, ty jsi jim dal! Tak co, šampione? Odvezeš mi ještě dodávku ze servisu?',
  bmw:'Počkej. Vidíš to červený bávo na odtahovce? To je Terezy. Mojí ségry!',
  follow:'Jeď za ním. Ale ať o nás neví.',
  roundabout:'Z kruháče na Drážku. Nech mezi náma pár aut.',
  close:'Uber trochu, kouká do zrcátka.',
  far:'Přidej, zmizí nám!',
  scratch:'Vidíš ten škrábanec na kufru? To jsem byl já. Učil jsem ségru couvat.',
  joke:'Tak proto jsi mě nechal řídit.',
  left:'Na konci doleva, na Dašickou.',
  teri:'No tak, Teri, zvedni to… Zase schránka. To už je dneska počtvrtý.',
  question:'Hele, a neměla to auto náhodou v servisu?',
  service:'Včera mi psala, že ho dává do servisu. K nám ale nedojela.',
  right:'Uhýbá doprava. Za ním!',
  hide:'Hele, hlídka! Zajeď vpravo do toho průjezdu a zastav.',
  lights:'Zhasni. Zhasni ty světla!',
  engine:'A ten motor taky, vole!',
  still:'Ani se nehni.',
  clear:'Dobrý, jsou pryč. Nastartuj, ještě ho vidím.',
  hall:'Tady, u tý haly. Nejezdi až k němu.',
  breakers:'Tohle není odstavný parkoviště. Tady se auta rozebíraj.',
  go:'Tak tam jdem.',
  return:'Vrátíme se po tmě. Já chci vědět, kdo jim ty auta vozí.',
};

const driver = new Set(['joke','question','go']);

// A spoken line can finish during a pause. Start the next one only on an
// active simulation frame, and ignore callbacks from a cancelled take.
export function dialogue(mission) {
  let current, queue=[];
  function stop() {
    const old=current;
    current=null;
    queue=[];
    old?.clip?.stop();
  }
  function tick() {
    if (current || !queue.length) return;
    const id=queue.shift();
    const take=current={id,driver:driver.has(id)};
    take.clip=mission.say(id,take.driver?'Ty':'Kuba',lines[id],()=>{
      if(current===take) current=null;
    },{meter:!take.driver});
  }
  function say(...ids) {
    stop();
    queue=ids;
    tick();
  }
  return {say,stop,tick,get line(){return current;},get busy(){return !!current || queue.length>0;}};
}
