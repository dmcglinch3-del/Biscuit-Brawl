// Phase 7: arenas. Each arena is plain data, so the simulation and the game can ask what an
// arena has (glass, stands, a concourse, a Jumbotron) without knowing how it is drawn.
// Every arena keeps the same playing surface (rink.js), so skating, goalies, faceoffs,
// benches and penalty boxes play the same everywhere; only the surroundings change.
export const ARENAS={
  backyard:{id:'backyard',name:'Backyard rink',league:'THE BACKYARD  /  PICKUP SERIES',
    blurb:'Snowbanks, floodlights, no glass',
    // Plywood boards with nothing on top: a big hit at the side boards flips the skater into a snowbank.
    glass:false,snowbank:true,concourse:false,jumbotron:false,crowd:false,
    fog:[.66,.72,.84],sky:[.52,.62,.8]},
  harbor:{id:'harbor',name:'Harbor Park',league:'HARBOR PARK  /  SUNSET SERIES',
    blurb:'Stands, plaza, fan mode',
    glass:true,snowbank:false,concourse:true,jumbotron:true,crowd:true,
    fog:[.45,.32,.46],sky:[.47,.36,.52]}
};
// The order the menu lists them in. The frozen pond is the third arena, still to be built.
export const ARENA_ORDER=['backyard','harbor'];
export const COMING_SOON=[{id:'pond',name:'Frozen pond',blurb:'Coming soon'}];
export const DEFAULT_ARENA='backyard';
export const ARENA_KEY='biscuit-arena';
// Own names only, so something like 'constructor' never counts as an arena.
export const isArena=id=>typeof id==='string'&&Object.hasOwn(ARENAS,id);
export const arenaById=id=>isArena(id)?ARENAS[id]:ARENAS[DEFAULT_ARENA];
// The arena to open with: ?arena= in the address, then the last pick saved in the browser,
// then the default. Unknown names fall through to the next choice.
export function chooseArena({search='',stored=null}={}){
  const fromUrl=/[?&]arena=([a-z]+)/i.exec(search||'')?.[1]?.toLowerCase();
  for(const id of [fromUrl,stored])if(isArena(id))return id;
  return DEFAULT_ARENA;
}
