// Edit works here. Categories follow filters, items follow their order in works.
function projectCatalog() {
  const two = n => String(n).padStart(2,'0');
  const repo = 'https://github.com/ibcyc/';
  const media = 'assets/projects/';
  const youtube = (videoId,cover,name,title,tag,description,art='night') => ({
    group:'Arts', videoId, name, title, tag, description, art,
    href:'https://www.youtube.com/watch?v='+videoId, images:['arts/'+cover+'.jpg']
  });
  const poolCredits = {
    tutorial:['游泳池場景製作全流程','https://b23.tv/8vfem1Z'],
    license:['Creative Commons Attribution 4.0','https://creativecommons.org/licenses/by/4.0/'],
    models:[
      ['Cyan Axolotl Minecraft','PaulaHumanesDonoso','https://skfb.ly/ootHG'],
      ['Crocodile - minecraft','!RadHer','https://skfb.ly/6YDvy'],
      ['Minecraft fox lamp','ellatamminen','https://skfb.ly/oT7xS'],
      ['Minecraft Redstone Lamp','Mareon','https://skfb.ly/6n7Bo']
    ]
  };
  // Image names are relative to assets/projects/. The first image is the cover.
  const works = [
    { name:'Voltline', group:'Builds', art:'voltline', href:'https://voltline.ibcyc.com/', website:true,
      tag:'Gamified Task Tracker',
      description:'Tasks become batteries on a conveyor belt. Working charges them, deadlines rust them, '+
        'and full ones fuse into pulse cubes. Build the factory with claws, filters and detectors.' },
    { name:'Tabby Surf', group:'Builds', art:'tabby', tag:'Chrome Extension',
      href:'https://chromewebstore.google.com/detail/ilpiaenbidfnijeiaecmeohldikmenig',
      description:'An animated bookmarks bar on every page: drag to sort, drop one site on another to make a folder. '+
        'Plus a new tab with video or image wallpapers. No accounts, no tracking.' },
    { name:'CharacterDesktop', group:'Builds', art:'cat', href:repo+'CharacterDesktop',
      description:'Turn any picture into a desktop pet you can drag around and poke.' },
    { name:'Dynamic Island Peek', group:'Builds', art:'island', href:repo+'dynamic-island-peek',
      description:'Keep a favorite photo in the Dynamic Island with an iOS Live Activity.' },
    { name:'Chamber', group:'Builds', art:'chamber', href:repo+'chamber',
      description:'A Unity sandbox where moving the furniture changes how a character behaves.' },

    { name:'Bloom Room', title:'Bloom Home', group:'Events', art:'room',
      href:'https://devpost.com/software/roombloom-45ioes', tag:'StormHacks 2026',
      images:[9,10,11,3,4,5,6,7,8,12,13,1,2].map(i=>'events/bloom-home/'+two(i)+'.jpg'),
      description:'Roommates earn furniture for a shared 3D home by finishing chores.' },
    { name:'PancreAI', group:'Events', art:'research',
      href:'https://devpost.com/software/pancreai', tag:'Fall Hacks 2026',
      images:['events/pancreai/01.jpg','events/pancreai/02.jpg'],
      description:'A prototype for patients and clinicians to follow pancreatic cancer research.' },
    { name:'Oh My Graph', group:'Events', art:'graph',
      href:'https://ibcyc.itch.io/oh-my-graph', tag:'SFU Summer Summit 2026',
      images:[1,4,5,2,3].map(i=>'events/oh-my-graph/'+two(i)+'.png'),
      description:'Plot points and dodge obstacles to pass a math test in this Unity game.' },

    youtube('88EY1HeXJFA','project-haven/short-film','Haven · Short Film','Project Haven – The Night Routine',
      'Minecraft Short Film','An evening in Greenfield, told through a nightly routine.','havenWindow'),
    youtube('9HJLW9TElLM','project-haven/timelapse','Haven · Timelapse','Project Haven – The Night Routine',
      'Minecraft Cinematic Timelapse','The build behind the short film, block by block.','havenBuild'),
    youtube('Put7lOcQJlM','ikinuki/part-1','Ikinuki · Part 1','Ikinuki – Part 1',
      'Minecraft Building Timelapse','A small inn, a gentle corner of the world.'),
    youtube('FK41nUk7NS0','ikinuki/part-2','Ikinuki · Part 2','Ikinuki – Part 2',
      'Minecraft Building Timelapse','The little details make the place.'),
    // YouTube plays this film on the deployed site but rejects loopback previews.
    { ...youtube('5_BCfAecitM','snowridge-mansion/cover','Snowridge Mansion','Snowridge Mansion',
      'Minecraft Showcase','A nighttime tour of the mansion and its furnished rooms.'),
      external:['localhost','127.0.0.1','[::1]'].includes(location.hostname) },
    youtube('qqtqjeRUORM','mentanico/cover','Mentanico','Mentanico',
      'Minecraft Showcase','A closer look at the waterside buildings of Mentanico.'),
    youtube('C2_VapZrCgc','fido-ads/cover','Fido Ads','Fido Ads',
      'Stop Motion','A handmade phone comes to life, inspired by Fido commercials.'),
    youtube('dxG5JwGIcPU','the-last-city/cover','The Last City','The Last City',
      'Miniature Showcase','A look inside the miniature world of the ROKR Parallel World MR01S.'),
    { name:'Pool', group:'Arts', art:'bridge', tag:'Blender · 3D Render',
      images:['arts/pool/close.jpg','arts/pool/far.jpg'], credits:poolCredits,
      description:'Two views of a tiled indoor pool shared by a few blocky visitors.' }
  ];

  // Empty categories stay out of the tab bar and keyboard navigation.
  // Add a Web work with website:true, href, images and art:'draft' to restore Web.
  const filters = ['Builds','Arts','Events','Web'].filter(name=>works.some(w=>w.group===name));
  return { filters, works, media };
}
