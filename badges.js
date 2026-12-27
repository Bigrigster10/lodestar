/* Badges. Every game has a mastery: eight steps, by how long you've played it or how many of its achievements you have, whichever says more.
   And there are badges for your whole library with the same eight steps, and one-time ones for a special moment. All of it is worked out from
   what the Library knows, so nothing is kept but which ones you've seen (the setting `badges`), to be able to say when there's a new one. */
(() => {
  const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Obsidian', 'Nova', 'Lodestar'], HOURS = [1, 5, 20, 50, 100, 250, 500, 1000], PART = [10, 30, 60, 90, 100], FEW = 5;   // a game with fewer achievements than that goes by hours only
  const n = (x) => Math.floor(x).toLocaleString(), step = (v, at) => at.filter((x) => v >= x).length, s1 = (v, w) => `${n(v)} ${w}${Math.floor(v) === 1 ? '' : 's'}`;
  const part = (g) => Math.max(0, ...(g.copies || [g]).map((c) => (c.total >= FEW ? (c.earned / c.total) * 100 : 0)));
  /** A game's mastery: { tier: 0 to 8, name, next }. The last three steps take hours: there's no more than every achievement. */
  function of(g) {
    const h = lTime(g) / 3600, p = part(g), tier = Math.max(step(h, HOURS), step(p, PART)), has = PART[tier] && (g.copies || [g]).some((c) => c.total >= FEW);
    return { tier, name: tier ? TIERS[tier - 1] : '', next: tier === TIERS.length ? '' : `${TIERS[tier]} at ${s1(HOURS[tier], 'hour')}${has ? ` or ${PART[tier] === 100 ? 'every achievement' : `${PART[tier]}% of the achievements`}` : ''}` };
  }

  /* ---------- the badges: [id, name, picture, steps, what a number of it means] ---------- */
  const A = 86400, FEW8 = [1, 3, 8, 15, 30, 50, 80, 120], SOME8 = [1, 5, 15, 40, 80, 150, 250, 400], TIME8 = [5, 25, 100, 250, 500, 1000, 2500, 5000];
  const got = (say) => (v) => `${s1(v, 'achievement')} ${say}`, games = (say) => (v) => `${s1(v, 'game')} ${say}`, played = (what) => (v) => `${n(v)} ${what} game${Math.floor(v) === 1 ? '' : 's'} played`;
  const GROUPS = [
    ['Achievements', [
      ['got', 'Achievement hunter', 'star', [25, 100, 500, 1500, 5000, 10000, 20000, 40000], got('unlocked')],
      ['done', 'Completionist', 'trophy', [1, 5, 15, 40, 100, 175, 275, 400], (v) => `every achievement in ${s1(v, 'game')}`],
      ['near', 'So close', 'target', SOME8, games('with 90% of the achievements or more')],
      ['half', 'Halfway there', 'half', [1, 5, 20, 50, 100, 200, 350, 500], games('with at least half of the achievements')],
      ['begun', 'First taste', 'flag', [3, 10, 30, 75, 150, 300, 500, 800], games('with an achievement')],
      ['rare', 'Rare finds', 'gem', [1, 10, 50, 150, 500, 1000, 2000, 4000], got('that fewer than 5% of players have')],
      ['ultra', 'One in a hundred', 'crown', [1, 5, 20, 50, 125, 300, 600, 1200], got('that fewer than 1% of players have')],
      ['common', 'One of the crowd', 'users', [10, 50, 150, 400, 900, 1800, 3000, 5000], got('that more than half of all players have')],
      ['deep', 'Deep dive', 'anchor', [10, 25, 50, 100, 175, 300, 500, 1000], (v) => `${s1(v, 'achievement')} in one game`],
      ['long', 'The long haul', 'mountain', [1, 2, 4, 8, 15, 25, 40, 60], games('finished that had 50 achievements or more')],
      ['hard', 'Glutton for punishment', 'skull', [1, 2, 4, 8, 14, 22, 35, 50], games('tagged Difficult or Souls-like with every achievement')],
      ['wide', 'Finished everywhere', 'grid', [2, 4, 6, 9, 12, 16, 20, 25], (v) => `every achievement in a game of ${s1(v, 'genre')}`],
    ]],
    ['Streaks and records', [
      ['row', 'On a roll', 'flame', [3, 7, 14, 30, 60, 100, 200, 365], (v) => `an achievement on ${s1(v, 'day')} in a row`],
      ['weeks', 'Week after week', 'calendar', [3, 6, 12, 20, 35, 52, 78, 104], (v) => `an achievement in ${s1(v, 'week')} in a row`],
      ['months', 'Never a month without', 'moon', [3, 6, 9, 12, 18, 24, 36, 60], (v) => `an achievement in ${s1(v, 'month')} in a row`],
      ['days', 'Regular', 'cup', [10, 50, 150, 300, 600, 1000, 1500, 2500], (v) => `${s1(v, 'day')} with an achievement`],
      ['years', 'Veteran', 'shield', [2, 3, 5, 7, 9, 12, 15, 20], (v) => `achievements in ${s1(v, 'different year')}`],
      ['burst', 'All at once', 'bolt', [2, 3, 4, 6, 9, 14, 20, 30], (v) => `${s1(v, 'achievement')} within the same minute`],
      ['combo', 'Combo', 'bolt', [3, 5, 8, 12, 18, 25, 40, 60], (v) => `${s1(v, 'achievement')} within one hour`],
      ['bigday', 'Big day', 'sun', [5, 10, 20, 35, 50, 75, 100, 150], (v) => `${s1(v, 'achievement')} on one day`],
      ['bigmonth', 'Big month', 'chart', [20, 50, 100, 200, 350, 500, 750, 1000], (v) => `${s1(v, 'achievement')} in one month`],
      ['bigyear', 'Big year', 'rocket', [50, 150, 400, 800, 1500, 2500, 4000, 6000], (v) => `${s1(v, 'achievement')} in one year`],
      ['mix', 'Channel surfer', 'dice', [2, 3, 4, 5, 6, 8, 10, 15], (v) => `achievements in ${s1(v, 'game')} on one day`],
    ]],
    ['Time of day', [
      ['night', 'Night owl', 'moon', [5, 25, 100, 250, 500, 1000, 2500, 5000], got('between midnight and 5 in the morning')],
      ['dawn', 'Early bird', 'sunrise', TIME8, got('between 5 and 9 in the morning')],
      ['lunch', 'Lunch break', 'cup', TIME8, got('between noon and 2')],
      ['prime', 'Prime time', 'tv', TIME8, got('between 8 in the evening and midnight')],
      ['weekend', 'Weekend warrior', 'sword', TIME8, got('on a Saturday or Sunday')],
      ['monday', 'Monday cure', 'cup', TIME8, got('on a Monday')],
      ['friday', 'Friday feeling', 'spark', TIME8, got('on a Friday')],
      ['clock', 'Around the clock', 'clock', [4, 8, 12, 15, 18, 21, 23, 24], (v) => `an achievement in ${n(v)} of the day's 24 hours`],
      ['dates', 'Every day of the year', 'calendar', [15, 50, 100, 175, 250, 300, 340, 366], (v) => `an achievement on ${n(v)} of the year's 366 dates`],
    ]],
    ['Play time', [
      ['hours', 'Time well spent', 'clock', [10, 100, 500, 1500, 4000, 7500, 12000, 20000], (v) => `${s1(v, 'hour')} played in all games together`],
      ['one', 'Devoted', 'heart', [10, 50, 100, 300, 1000, 2000, 3500, 5000], (v) => `${s1(v, 'hour')} in one game`],
      ['h10', 'Settled in', 'house', SOME8, games('played for 10 hours or more')],
      ['h50', 'Old friends', 'heart', [1, 3, 8, 15, 30, 50, 75, 100], games('played for 50 hours or more')],
      ['h100', 'Hundred club', 'crown', [1, 2, 5, 10, 18, 30, 45, 60], games('played for 100 hours or more')],
      ['spread', 'Many hats', 'grid', [2, 4, 7, 10, 14, 18, 22, 27], (v) => `10 hours or more in ${s1(v, 'genre')}`],
      ['own', 'Home grown', 'house', [5, 25, 75, 200, 500, 1000, 2000, 4000], (v) => `${s1(v, 'hour')} in games from your own folders`],
      ['retroh', 'Old school', 'pad', [1, 5, 20, 60, 150, 300, 600, 1000], (v) => `${s1(v, 'hour')} in console games`],
    ]],
    ['Your library', [
      ['master', 'Game master', 'medal', [1, 5, 15, 40, 100, 175, 275, 400], games('at Gold mastery or better')],
      ['peak', 'Top of the mountain', 'mountain', [1, 3, 8, 20, 50, 100, 175, 275], games('at Diamond mastery or better')],
      ['games', 'Collector', 'stack', [10, 50, 200, 500, 1000, 2000, 3500, 5000], games('in your library')],
      ['tried', 'Curious', 'compass', [5, 25, 75, 200, 500, 800, 1200, 2000], (v) => `${s1(v, 'different game')} played`],
      ['genres', 'All-rounder', 'dice', [3, 6, 9, 12, 15, 20, 25, 30], (v) => `games of ${s1(v, 'genre')} played`],
      ['moods', 'In every mood', 'palette', [3, 6, 9, 12, 15, 18, 21, 25], (v) => `games of ${s1(v, 'mood')} played`],
      ['here', 'Ready to play', 'disk', [3, 10, 25, 50, 100, 175, 275, 400], games('on this PC')],
      ['taste', 'Good taste', 'thumb', [3, 10, 25, 60, 120, 200, 320, 500], games('played that 90% of players like')],
      ['hidden', 'Hidden gems', 'gem', [1, 3, 8, 15, 30, 50, 80, 120], games('played that few people know and most of them like')],
      ['famous', 'Everyone was there', 'users', [3, 10, 20, 35, 55, 80, 110, 150], games('played with 100,000 reviews or more')],
      ['odd', 'Someone has to like it', 'ghost', [1, 2, 4, 8, 14, 22, 35, 50], games('played that fewer than half of players like')],
      ['old', 'Time traveler', 'hourglass', [1, 5, 15, 30, 60, 100, 160, 250], games('played that came out 15 years ago or earlier')],
      ['decades', 'Through the decades', 'hourglass', [2, 3, 4, 5], (v) => `games from ${s1(v, 'decade')} played`],
      ['series', 'Trilogy', 'books', [1, 2, 4, 8, 14, 22, 32, 45], (v) => `${n(v)} series with three games or more played`],
      ['fan', 'Superfan', 'heart', [2, 3, 4, 6, 8, 10, 13, 16], games('played from one series')],
      ['co', 'Better together', 'users', [1, 5, 15, 35, 70, 120, 180, 250], played('co-op')],
      ['couch', 'Couch party', 'sofa', [1, 3, 8, 15, 30, 50, 80, 120], (v) => `${s1(v, 'game')} played that you can share a screen in`],
      ['solo', 'Lone wolf', 'paw', [5, 25, 75, 150, 300, 500, 800, 1200], (v) => `${s1(v, 'game')} played that you play alone`],
      ['vr', 'Another reality', 'vr', [1, 3, 6, 10, 18, 30, 45, 60], played('VR')],
    ]],
    ['Places', [
      ['from', 'Everywhere', 'globe', [2, 3, 4, 5, 6, 7, 8, 9], (v) => `games from ${s1(v, 'place')}, like Steam, Epic and consoles`],
      ['twice', 'Twice as nice', 'stack', FEW8, games('you have in more than one place')],
      ['family', 'Family ties', 'users', [1, 10, 30, 75, 150, 300, 500, 800], games('from your Steam family')],
      ...[['steam', 'Full steam ahead'], ['epic', 'Epic tale'], ['gog', 'Good old times'], ['xbox', 'Green light'], ['psn', 'Station master'], ['ra', 'Retro hero'], ['local', 'My own folders']].map(([k, name]) => ['at.' + k, name, 'flag', [1, 10, 40, 100, 250, 500, 1000, 2000], games(k === 'local' ? 'from your own folders' : `from ${{ steam: 'Steam', epic: 'Epic', gog: 'GOG', xbox: 'Xbox', psn: 'PlayStation', ra: 'RetroAchievements' }[k]}`)]),
    ]],
    ['Consoles', [
      ['roms', 'Cartridge collector', 'cart', [10, 50, 150, 400, 1000, 2500, 5000, 10000], (v) => `${s1(v, 'console game')}`],
      ['romplay', 'Blow on it first', 'pad', [1, 5, 15, 30, 60, 100, 160, 250], (v) => `${s1(v, 'console game')} played`],
      ['systems', 'Living room museum', 'tv', [1, 3, 5, 8, 12, 16, 20, 26], (v) => `games for ${s1(v, 'console')}`],
      ...[['nin', 'It\'s-a me', 'mushroom', 'a Nintendo console'], ['son', 'Startup sound', 'pad', 'a PlayStation'], ['seg', 'Blast from the past', 'bolt', 'a Sega console'], ['hand', 'Batteries not included', 'handheld', 'a handheld'], ['arc', 'Insert coin', 'coin', 'an arcade machine']].map(([k, name, pic, what]) => ['on.' + k, name, pic, [1, 10, 30, 75, 150, 300, 600, 1200], games('for ' + what)]),
    ]],
    ['Genres', [['Action', 'Action hero', 'sword'], ['Adventure', 'Adventurer', 'map'], ['RPG', 'Main character', 'shield'], ['Strategy', 'Mastermind', 'chess'], ['Simulation', 'Just like the real thing', 'gear'], ['Racing', 'Pole position', 'flag'], ['Sports', 'Athlete', 'ball'], ['Shooter', 'Sharpshooter', 'target'], ['FPS', 'Through their eyes', 'eye'], ['Horror', 'Afraid of nothing', 'ghost'], ['Platformer', 'Leap of faith', 'steps'], ['Puzzle', 'Big brain', 'puzzle'], ['Fighting', 'Round one', 'fist'], ['Survival', 'Last one standing', 'tent'], ['Roguelike', 'Die and try again', 'skull'], ['Roguelite', 'One more run', 'skull'], ['Metroidvania', 'I\'ll come back later', 'key'], ['Souls-like', 'Praise the bonfire', 'flame'], ['Stealth', 'Never seen', 'eye'], ['Hack and Slash', 'Button masher', 'sword'], ['Tower Defense', 'Hold the line', 'tower'], ['City Builder', 'Mayor', 'city'], ['Management', 'The boss', 'chart'], ['Turn-Based Strategy', 'Your move', 'chess'], ['Card Game', 'Ace up your sleeve', 'cards'], ['Visual Novel', 'Bookworm', 'books'], ['Battle Royale', 'Winner, winner', 'crown'], ['MMORPG', 'Looking for group', 'users'], ['Rhythm', 'Perfect beat', 'note'], ['Party Game', 'Life of the party', 'spark'], ['Walking Simulator', 'Taking a stroll', 'steps'], ['Driving', 'Sunday driver', 'wheel']].map(([t, name, pic]) => ['g.' + t, name, pic, [1, 5, 15, 30, 60, 100, 175, 300], played(t)])],
    ['Moods', [['Indie', 'Small studio, big heart', 'heart'], ['Casual', 'No pressure', 'cup'], ['Open World', 'What\'s over there?', 'map'], ['Story Rich', 'Tell me more', 'books'], ['Sandbox', 'My rules', 'grid'], ['Building', 'Architect', 'house'], ['Anime', 'Opening theme', 'spark'], ['Sci-fi', 'Into the future', 'rocket'], ['Fantasy', 'Here be dragons', 'wand'], ['Zombies', 'Brains', 'skull'], ['Retro', 'They made them better', 'cart'], ['Pixel Graphics', 'Every pixel counts', 'grid'], ['Relaxing', 'Deep breath', 'leaf'], ['Funny', 'Good laugh', 'smile'], ['Difficult', 'Bring it on', 'mountain'], ['Atmospheric', 'Lights off, sound up', 'moon'], ['Cyberpunk', 'Neon nights', 'chip'], ['Space', 'Stargazer', 'planet'], ['Medieval', 'Knight', 'shield'], ['Post-apocalyptic', 'After the end', 'tent'], ['Exploration', 'Off the map', 'compass'], ['Psychological Horror', 'It\'s all in your head', 'eye'], ['Family Friendly', 'For everyone', 'users'], ['Classic', 'They call it a classic', 'trophy'], ['Free to Play', 'Free of charge', 'coin']].map(([t, name, pic]) => ['g.' + t, name, pic, [1, 5, 15, 40, 80, 140, 225, 350], played(t)])],
    ['Keeping order', [
      ['favs', 'Hall of fame', 'star', [1, 5, 10, 20, 35, 50, 75, 100], games('starred as a favorite')],
      ['cols', 'Librarian', 'books', [1, 3, 5, 8, 12, 16, 22, 30], (v) => `${s1(v, 'collection')} made`],
      ['plan', 'The planner', 'list', [1, 5, 15, 30, 60, 100, 175, 300], games('on your plan')],
      ['plandone', 'Credits rolled', 'check', [1, 5, 15, 30, 60, 100, 175, 300], games('in Finished on your plan')],
      ['notes', 'Dear diary', 'pen', [1, 3, 8, 15, 30, 50, 80, 120], games('with a note')],
      ['wishes', 'Dreamer', 'spark', [1, 5, 15, 30, 60, 100, 175, 300], games('on your wishlist')],
    ]],
    ['Just for fun', [
      ['letters', 'A to Z', 'letters', [5, 10, 14, 17, 20, 22, 24, 26], (v) => `games played that start with ${n(v)} different letters`],
      ['numbers', 'Sequel enjoyer', 'letters', [3, 10, 25, 50, 100, 160, 240, 350], games('played with a number in the name')],
      ['short', 'Short and sweet', 'letters', [1, 3, 6, 10, 16, 25, 35, 50], games('played with a name of five letters or less')],
      ['wordy', 'What was it called again?', 'letters', [1, 3, 8, 15, 30, 50, 80, 120], games('played with a name of 35 letters or more')],
      ['the', 'The badge', 'letters', [1, 5, 12, 25, 45, 70, 100, 150], games('played that start with "The"')],
      ['all', 'Badge collector', 'medal', [5, 20, 40, 60, 80, 100, 125, 150], (v) => `${s1(v, 'other badge')} earned`],
      ['shiny', 'Polished', 'gem', [1, 5, 12, 25, 40, 60, 80, 110], (v) => `${s1(v, 'other badge')} at Diamond or better`],
    ]],
    ['Special moments', [
      ['x.newyear', 'Happy new year', 'spark', 'an achievement on January 1'], ['x.valentine', 'It\'s a date', 'heart', 'an achievement on February 14'], ['x.leap', 'Leap day', 'steps', 'an achievement on February 29'], ['x.pi', 'Slice of pi', 'half', 'an achievement on March 14, 3/14'],
      ['x.fool', 'No joke', 'smile', 'an achievement on April 1'], ['x.may4', 'May the fourth', 'planet', 'an achievement on May 4'], ['x.halloween', 'Trick or treat', 'ghost', 'an achievement on October 31'], ['x.xmas', 'Under the tree', 'tree', 'an achievement on December 25'],
      ['x.eve', 'One last thing', 'hourglass', 'an achievement on December 31'], ['x.f13', 'Not superstitious', 'skull', 'an achievement on a Friday the 13th'], ['x.zero', 'Stroke of midnight', 'moon', 'an achievement at 12:00 midnight'], ['x.leet', 'Leet', 'chip', 'an achievement at 13:37, or 1:37 in the afternoon'],
      ['x.twins', 'Four of a kind', 'dice', 'an achievement at 22:22, or 10:22 in the evening'], ['x.week', 'Seven out of seven', 'calendar', 'an achievement on every day of one week, Monday to Sunday'], ['x.allnight', 'All-nighter', 'moon', 'an achievement in every hour from midnight to 5, in one night'], ['x.bookends', 'Bookends', 'books', 'an achievement on the first and the last day of the same year'],
      ['x.speed', 'Speedrun', 'bolt', '100% in a game within a day of its first achievement, with 10 or more to get'], ['x.slow', 'Slow and steady', 'snail', '100% in a game more than a year after its first achievement'], ['x.back', 'Welcome back', 'house', 'an achievement in a game after a year without one'], ['x.back5', 'Long time no see', 'hourglass', 'an achievement in a game after five years without one'],
      ['x.last', 'Saved the best for last', 'crown', 'the rarest achievement of a game was the last one you needed'], ['x.half1', 'One in two hundred', 'gem', 'an achievement that fewer than 0.5% of players have'], ['x.tenth', 'One in a thousand', 'gem', 'an achievement that fewer than 0.1% of players have'], ['x.both', 'Seen it twice', 'stack', 'every achievement in the same game in two places'],
      ['x.full', 'Whole series', 'trophy', 'every achievement in three games of one series'], ['x.day', 'Lost track of time', 'clock', '24 hours in one game'], ['x.triple', 'Four digits', 'crown', '1,000 hours in one game'], ['x.tiny', 'One and done', 'check', 'every achievement in a game that has fewer than 10'],
    ].map(([id, name, pic, say]) => [id, name, pic, [1], () => say])],
  ];
  const KINDS = GROUPS.flatMap(([group, l]) => l.map((k) => [...k, group]));
  const MAKERS = { nin: ['snes', 'sfc', 'nes', 'famicom', 'n64', 'gb', 'gbc', 'gba', 'nds', 'n3ds', 'gc', 'wii', 'wiiu', 'switch'], son: ['psx', 'ps2', 'ps3', 'ps4', 'psp', 'psvita'], seg: ['genesis', 'megadrive', 'mastersystem', 'gamegear', 'segacd', 'megacd', 'sega32x', 'saturn', 'dreamcast'], hand: ['gb', 'gbc', 'gba', 'nds', 'n3ds', 'psp', 'psvita', 'gamegear', 'atarilynx'], arc: ['arcade', 'mame', 'neogeo'] };
  const ART = {
    medal: '<circle cx="12" cy="9" r="5.5"/><path d="m8.700 13.400-1.700 7.600 5-2.800 5 2.800-1.700-7.600M12 7v4M10 9h4"/>', trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5H5v1.5A3 3 0 0 0 8 9.500M16 5h3v1.500a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4v3h-4z"/>', star: '<path d="m12 3.5 2.6 5.4 5.9.800-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.900L3.5 9.700l5.9-.800z"/>', gem: '<path d="M7 4.500h10l4 5-9 10.5-9-10.500zM3 9.500h18M9 9.500l3 10.5 3-10.5-3-5z"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>', heart: '<path d="M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 6.7 4.5 4.5 0 0 1 20.5 9c0 6-8.5 11-8.5 11z"/>',
    stack: '<path d="m12 3.5 8.5 4.500L12 12.5 3.5 8zM3.5 12l8.5 4.5 8.5-4.500M3.5 16l8.5 4.5 8.5-4.5"/>', compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>', dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.5 8.500h.01M15.5 8.500h.01M12 12h.01M8.5 15.500h.01M15.5 15.500h.01" stroke-width="2.6"/>', flame: '<path d="M12 3c1 4 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.5-3.5 2-5.5 1.5.500 2 1.5 2 2.500C12 9 12.5 6 12 3z"/>', moon: '<path d="M19.5 14.500A8 8 0 0 1 9.5 4.500a8 8 0 1 0 10 10z"/>', globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.500c2.5 2.5 3.5 5.5 3.5 8.500s-1 6-3.5 8.500c-2.5-2.5-3.5-5.5-3.5-8.500s1-6 3.5-8.500z"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01" stroke-width="2.6"/>', half: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.500V12h8.500"/>', flag: '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>', crown: '<path d="m4 8 4 4 4-7 4 7 4-4-1.500 11h-13z"/>', users: '<circle cx="9" cy="9" r="3.2"/><path d="M3.500 19c0-3.300 2.4-5.500 5.500-5.500s5.500 2.200 5.500 5.500M15.500 6.200a3.200 3.200 0 0 1 0 5.600M17 14c2.200.700 3.500 2.500 3.500 5"/>',
    anchor: '<circle cx="12" cy="5.500" r="2"/><path d="M12 7.500V20M8 11h8M4.500 13.500c.500 4 3.500 6.500 7.500 6.500s7-2.500 7.500-6.500"/>', mountain: '<path d="m3 19 6.500-12 4 7 2-3L21 19zM8 9.800l1.500 1.700 1.500-1.700"/>', skull: '<path d="M7.500 16.500A7.500 7.500 0 1 1 16.500 16.500V20h-9zM10.500 20v-2M13.500 20v-2"/><path d="M9 11.500h.01M15 11.500h.01" stroke-width="3"/>', grid: '<path d="M4.500 4.500h6v6h-6zM13.500 4.500h6v6h-6zM4.500 13.500h6v6h-6zM13.500 13.500h6v6h-6z"/>',
    calendar: '<path d="M4 6h16v14H4zM4 10.500h16M8.500 3.500V8M15.500 3.500V8"/>', cup: '<path d="M5 9h12v6a4.500 4.500 0 0 1-4.500 4.500h-3A4.500 4.500 0 0 1 5 15zM17 10.500h1.500a2.250 2.250 0 0 1 0 4.500H17M9 3.500v2.500M13 3.500v2.500"/>', shield: '<path d="M12 3.500 19 6v6c0 4.500-3 7.300-7 8.500-4-1.200-7-4-7-8.500V6z"/>', bolt: '<path d="M13.500 3 5.500 13.500h5L10 21l8.500-11h-5.500z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M18.400 5.600l-1.800 1.800M7.400 16.600l-1.800 1.800"/>',
    sunrise: '<path d="M3.500 18h17M7 18a5 5 0 0 1 10 0M12 4v5M9.500 6.500 12 4l2.500 2.500M4.500 11.500l1.800 1.300M19.500 11.500l-1.800 1.300"/>', chart: '<path d="M4 20h16M7 20v-6M12 20V9M17 20V5"/>', rocket: '<path d="M12 3c3.500 2.500 4.500 6 4.500 9v4h-9v-4c0-3 1-6.500 4.500-9zM7.500 12 4.500 15v3l3-2M16.500 12l3 3v3l-3-2M10.500 19.500h3"/><circle cx="12" cy="10" r="1.500"/>', tv: '<path d="M3.500 7.500h17v11h-17zM8 3.500l4 4 4-4"/>', sword: '<path d="M19.500 4.500 9 15M19.500 4.500H15L6.500 13M19.500 4.500V9L11 17.500M5 12l7 7M8 16l-4 4"/>',
    spark: '<path d="M12 3.500 13.800 10 20.500 12l-6.700 2L12 20.500 10.200 14 3.500 12l6.700-2z"/>', house: '<path d="M4 11.500 12 4l8 7.500M6 10v9.500h12V10M10 19.500V14h4v5.500"/>', pad: '<path d="M8 7h8a5 5 0 0 1 5 5.500c0 3-1 5-2.500 5S16 15 14.500 15h-5C8 15 7 17.500 5.500 17.500S3 15.500 3 12.500A5 5 0 0 1 8 7zM8 9.500v3M6.500 11h3M15 10h.01M17 12h.01"/>', palette: '<path d="M12 3.500a8.500 8.500 0 1 0 0 17c1.500 0 2-1 1.500-2.200-.600-1.300.200-2.300 1.500-2.300h2.500a3 3 0 0 0 3-3c0-5.200-3.800-9.500-8.500-9.500z"/><path d="M7.500 12h.01M9.500 8h.01M14 7.500h.01" stroke-width="2.4"/>', disk: '<path d="M4 5.500h16v13H4zM4 14.500h16M16.500 16.500h.01M7 16.500h5"/>',
    thumb: '<path d="M7 11v9H4v-9zM7 11l4-7.500c1.500 0 2.500 1 2.500 2.500v3.500H19a1.500 1.500 0 0 1 1.500 1.800l-1.300 7a2 2 0 0 1-2 1.700H7"/>', ghost: '<path d="M5.500 20V11a6.500 6.500 0 0 1 13 0v9l-2.200-1.800L14.200 20 12 18.200 9.800 20l-2.100-1.800z"/><path d="M9.500 11h.01M14.500 11h.01" stroke-width="2.6"/>', hourglass: '<path d="M6.500 3.500h11M6.500 20.500h11M8 3.500c0 5 3 6 3 8.500s-3 3.500-3 8.500M16 3.500c0 5-3 6-3 8.500s3 3.500 3 8.500"/>', books: '<path d="M4 4.500h4v15H4zM8 4.500h4v15H8zM13.200 5.500l3.800-1 3.800 14-3.800 1z"/>', sofa: '<path d="M6 11V7.500A2 2 0 0 1 8 5.500h8a2 2 0 0 1 2 2V11M3.500 11.500a2 2 0 0 1 4 0V14h9v-2.500a2 2 0 0 1 4 0v6h-17zM6 17.500v2M18 17.500v2"/>',
    paw: '<path d="M12 12c2.800 0 5 2.800 5 5 0 1.700-1.200 2.500-2.500 2.500-1 0-1.500-.500-2.500-.500s-1.500.500-2.500.500C8.200 19.500 7 18.700 7 17c0-2.200 2.200-5 5-5z"/><path d="M5 11.500h.01M9 6.500h.01M15 6.500h.01M19 11.500h.01" stroke-width="3.6"/>', vr: '<path d="M3.500 8h17v8.500h-5L13.500 14h-3l-2 2.500h-5z"/>', cart: '<path d="M5 4h14v16h-3v-2.500H8V20H5zM8.500 7h7v6h-7z"/>', mushroom: '<path d="M4 12.500C4 7.500 7.500 4 12 4s8 3.500 8 8.500zM9 12.500V17a3 3 0 0 0 6 0v-4.500M9 8h.01M14.500 7.500h.01"/>', handheld: '<path d="M6.500 3h11v18h-11zM9 6h6v5H9zM9.500 14.500v3M8 16h3M15.500 15.500h.01"/>', coin: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500v9M9.500 9.500h5M9.500 14.500h5"/>',
    map: '<path d="m4 6 5.500-2 5 2L20 4v14l-5.500 2-5-2L4 20zM9.500 4v14M14.500 6v14"/>', chess: '<path d="M8 20h8M9 20c0-5 1.500-6 1.500-8.500h3C13.500 14 15 15 15 20M9 11.500h6"/><circle cx="12" cy="7.500" r="3.500"/>', gear: '<circle cx="12" cy="12" r="3.200"/><path d="M12 3.500v3M12 17.500v3M3.500 12h3M17.500 12h3M6 6l2.100 2.100M15.900 15.900 18 18M18 6l-2.100 2.100M8.100 15.900 6 18"/>', ball: '<circle cx="12" cy="12" r="8.500"/><path d="M12 8l3.500 2.600-1.300 4.200H9.800L8.500 10.600zM12 8V3.500M15.500 10.600l4.500-1.500M14.200 14.800l2.700 3.700M9.800 14.800l-2.700 3.700M8.500 10.600 4 9.100"/>', eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
    steps: '<path d="M3.500 19.500h5v-5h5v-5h5v-5h2"/>', puzzle: '<path d="M4.500 8.500h4.200a2.200 2.200 0 1 1 4.200 0h4.100v4a2.200 2.200 0 1 1 0 4.200v3.300H4.500z"/>', fist: '<path d="M6 12V8.500a1.500 1.500 0 0 1 3 0M9 8.500V7a1.500 1.500 0 0 1 3 0v1.500M12 8.500V7a1.500 1.500 0 0 1 3 0v2M15 9a1.500 1.500 0 0 1 3 0v5a5.500 5.500 0 0 1-5.500 5.500H11A5 5 0 0 1 6 14.500V12h5"/>', tent: '<path d="M3 19.500 12 5l9 14.500zM12 5v7M9 19.500l3-7.500 3 7.500"/>', key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3.500M15 12v2.500"/>', tower: '<path d="M7 20.500V10.500H5.500v-6H8v2h2.500v-2h3v2H16v-2h2.500v6H17v10zM10.500 20.500V16h3v4.500"/>', city: '<path d="M3.500 20h17M5 20V9h5v11M10 20V4.500h5V20M15 20v-8h4v8M7.500 12.500h.01M7.500 16h.01M12.500 8.500h.01M12.500 12.500h.01"/>',
    cards: '<path d="M9 5.500h9.500v13H9zM9 8 5 9.200l3 11 6-1.700M13.800 9.500l2 2.500-2 2.500-2-2.500z"/>', note: '<path d="M9 17.500V5.500l10-2v12"/><circle cx="6.500" cy="17.500" r="2.500"/><circle cx="16.500" cy="15.500" r="2.500"/>', wheel: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.200"/><path d="M3.500 11l6.500.500M14 11.500l6.500-.500M12 14.200v6.300"/>', wand: '<path d="M4 20 15 9M17 3.500v4M15 5.500h4M20 10.500v3M18.500 12h3M10.500 4.500v2.500M9.200 5.800h2.600"/>', leaf: '<path d="M5 19C5 9 11 5 20 4.500 20 14 15.500 18.500 8 17M5 19c2-5 5-7.500 9-9"/>', smile: '<circle cx="12" cy="12" r="8.500"/><path d="M8 13.500c.800 2 2.200 3 4 3s3.200-1 4-3M9 9.500h.01M15 9.500h.01"/>', chip: '<path d="M7 7h10v10H7zM10 10h4v4h-4zM9.500 7V3.500M14.500 7V3.500M9.500 20.500V17M14.500 20.500V17M7 9.500H3.500M7 14.500H3.500M20.500 9.500H17M20.500 14.500H17"/>',
    planet: '<circle cx="12" cy="12" r="5.500"/><path d="M7 14.500c-3 2-4.500 3.500-4 4.300 1 1.500 6-1 11-4.500s8.300-7.500 7.300-9c-.500-.800-2.600-.200-5.300 1.200"/>', list: '<path d="M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.01M4.500 12h.01M4.500 17.500h.01"/>', check: '<circle cx="12" cy="12" r="8.500"/><path d="m8 12.300 2.800 2.700L16 9.500"/>', pen: '<path d="m4.500 19.500 1-4L16 5l3 3L8.500 18.500zM14 7l3 3"/>', letters: '<path d="m3.500 18 4.500-12 4.500 12M5 14h6M15 6h5.500L15 18h5.500"/>', tree: '<path d="m12 3 5 6.500h-2.500L19 15H5l4.500-5.500H7zM12 15v5.500"/>', snail: '<path d="M3.500 18.500h14c2 0 3-1.500 3-3.500V9M20.500 9l1-2.500M20.500 9 18.500 6.500"/><circle cx="10" cy="12.500" r="6"/><path d="M10 12.500a2 2 0 1 1 2 2.500"/>',
  };
  const art = (what, tier, cls = '') => `<span class="gbdg t${tier} ${cls}" aria-hidden="true"><svg viewBox="0 0 24 24">${ART[what] || ART.medal}</svg></span>`;

  /** The most in a row in a set of whole numbers. */
  function longest(set) { let best = 0, run = 0, prev = -9; for (const d of [...set].sort((a, b) => a - b)) { run = d === prev + 1 ? run + 1 : 1; prev = d; if (run > best) best = run; } return best; }
  /** What the badges count: { done: 12, … } */
  function count() {
    const all = lEvery().filter((g) => !lHid(g)), out = Object.fromEntries(KINDS.map(([id]) => [id, 0])), add = (k, v = 1) => { out[k] += v; }, top = (k, v) => { if (v > out[k]) out[k] = v; }, yes = (k) => { out['x.' + k] = 1; };
    const sets = {}, put = (k, v) => (sets[k] = sets[k] || new Set()).add(v), size = (k) => (sets[k] ? sets[k].size : 0), sums = {}, sum = (k, key, v = 1) => { const m = (sums[k] = sums[k] || new Map()); m.set(key, (m.get(key) || 0) + v); }, most = (k) => { let b = 0; if (sums[k]) for (const v of sums[k].values()) if (v > b) b = v; return b; };
    const times = [], wk = new Map(), nights = new Map(), per = new Map(), old = Date.now() / 1000 - 15 * 365.25 * A;
    for (const g of all) {
      const secs = lTime(g), h = secs / 3600, copies = g.copies || [g], did = !!(g.last || g.earned || g.played || secs >= 60), seen = new Set(), ab = lAbout(g) || {}, tags = lTags(g), can = ab.can || [], tier = of(g).tier, ends = copies.filter((c) => c.total > 0 && c.earned >= c.total), done = ends.length > 0, p = Math.max(0, ...copies.map((c) => (c.total ? c.earned / c.total : 0)));
      add('games'); add('hours', h); top('one', h); if (h >= 10) add('h10'); if (h >= 50) add('h50'); if (h >= 100) add('h100'); if (h >= 24) yes('day'); if (h >= 1000) yes('triple');
      if (tier >= 3) add('master'); if (tier >= 5) add('peak');
      for (const t of tags) { if (LGENRES.has(t)) sum('gh', t, h); if (did && 'g.' + t in out) add('g.' + t); if (done && LGENRES.has(t)) put('wide', t); if (did) put(LGENRES.has(t) ? 'genres' : 'moods', t); }
      if (done) { add('done'); if (ends.length > 1) yes('both'); if (ends.some((c) => c.total >= 50)) add('long'); if (ends.some((c) => c.total < 10)) yes('tiny'); if (tags.includes('Difficult') || tags.includes('Souls-like')) add('hard'); if (ab.series) sum('full', ab.series); }
      if (p > 0) add('begun'); if (p >= 0.5) add('half'); if (p >= 0.9) add('near');
      if (did) {
        add('tried'); const votes = ab.votes || 0, score = votes >= 50 ? ab.score || 0 : 0, name = g.name.trim();
        if (score >= 90) add('taste'); if (score >= 80 && votes < 1000) add('hidden'); if (votes >= 1e5) add('famous'); if (score > 0 && score < 50) add('odd');
        if (ab.released > 0) { if (ab.released <= old) add('old'); put('decades', Math.floor(new Date(ab.released * 1000).getFullYear() / 10)); } if (ab.series) sum('series', ab.series);
        if (can.includes('coop')) add('co'); if (can.includes('couch')) add('couch'); if (can.includes('vr')) add('vr'); if (can.includes('single') && !can.some((c) => ['multi', 'coop', 'couch'].includes(c))) add('solo');
        const a = name[0] && name[0].normalize('NFD')[0].toUpperCase(); if (a >= 'A' && a <= 'Z') put('letters', a); if (/\d|\b[IVX]{2,}\b/.test(name)) add('numbers'); if (name.replace(/[^\p{L}\p{N}]/gu, '').length <= 5) add('short'); if (name.length >= 35) add('wordy'); if (/^the /i.test(name)) add('the');
      }
      const from = new Set([g.source, ...(g.also || []), ...copies.map((c) => c.source)]); if (g.sys) { from.clear(); from.add('rom'); } for (const x of from) { if (!x) continue; put('from', x); if ('at.' + x in out) add('at.' + x); }
      if (copies.length > 1) add('twice'); if (copies.some((c) => c.family)) add('family'); if (from.has('local')) add('own', h);
      if (g.sys) { add('roms'); put('systems', g.sys); add('retroh', h); if (did) add('romplay'); for (const k in MAKERS) if (MAKERS[k].includes(g.sys)) add('on.' + k); } else if (lPc(g)) add('here');
      for (const c of copies) {
        const list = Array.isArray(c.achievements) ? c.achievements : [], mine = []; top('deep', c.earned || 0);
        if (!list.length) add('got', c.earned || 0);
        for (const a of list) {
          if (!a.earned) continue; if (a.time > 0) mine.push(a); const k = plainName(a.name) + '|' + (a.time || a.id); if (seen.has(k)) continue; seen.add(k);
          add('got'); if (a.rarity > 0) { if (a.rarity < 5) add('rare'); if (a.rarity < 1) add('ultra'); if (a.rarity < 0.5) yes('half1'); if (a.rarity < 0.1) yes('tenth'); if (a.rarity > 50) add('common'); }
          if (!(a.time > 0)) continue;
          const d = new Date(a.time * 1000), y = d.getFullYear(), m = d.getMonth(), date = d.getDate(), hr = d.getHours(), w = d.getDay(), day = Math.round(Date.UTC(y, m, date) / 864e5), md = (m + 1) * 100 + date;
          times.push(a.time); sum('min', Math.floor(a.time / 60)); sum('day', day); sum('month', y * 12 + m); sum('year', y); put('clock', hr); put('dates', md); put('week', Math.floor((day + 3) / 7));
          if (hr < 5) { add('night'); nights.set(day, (nights.get(day) || 0) | (1 << hr)); } else if (hr < 9) add('dawn'); else if (hr >= 20) add('prime'); if (hr === 12 || hr === 13) add('lunch');
          if (w === 0 || w === 6) add('weekend'); if (w === 1) add('monday'); if (w === 5) add('friday'); const wn = Math.floor((day + 3) / 7); wk.set(wn, (wk.get(wn) || 0) | (1 << w));
          let gs = per.get(day); if (!gs) per.set(day, gs = new Set()); gs.add(g.key);
          const on = { 101: 'newyear', 214: 'valentine', 229: 'leap', 314: 'pi', 401: 'fool', 504: 'may4', 1031: 'halloween', 1225: 'xmas', 1231: 'eve' }[md]; if (on) yes(on); if (w === 5 && date === 13) yes('f13'); if (md === 101) put('jan', y); if (md === 1231) put('dec', y);
          const hm = hr * 100 + d.getMinutes(); if (hm === 0) yes('zero'); if (hm === 1337) yes('leet'); if (hm === 2222) yes('twins');
        }
        if (mine.length < 2) continue;
        mine.sort((a, b) => a.time - b.time); for (let i = 1; i < mine.length; i++) { const gap = mine[i].time - mine[i - 1].time; if (gap >= 365 * A) yes('back'); if (gap >= 5 * 365 * A) yes('back5'); }
        if (c.total > 0 && c.earned >= c.total && mine.length >= c.total) { const z = mine[mine.length - 1], span = z.time - mine[0].time; if (span <= A && c.total >= 10) yes('speed'); if (span > 365 * A) yes('slow'); if (c.total >= 5 && z.rarity > 0 && mine.every((a) => a === z || a.rarity > z.rarity)) yes('last'); }
      }
    }
    times.sort((a, b) => a - b); for (let i = 0, j = 0; i < times.length; i++) { while (times[i] - times[j] >= 3600) j++; if (i - j + 1 > out.combo) out.combo = i - j + 1; }
    const keys = (k) => (sums[k] ? sums[k].keys() : []), P = S.prefs;
    Object.assign(out, { row: longest(keys('day')), weeks: longest(sets.week || []), months: longest(keys('month')), days: sums.day ? sums.day.size : 0, years: sums.year ? sums.year.size : 0, burst: most('min'), bigday: most('day'), bigmonth: most('month'), bigyear: most('year'), mix: Math.max(0, ...[...per.values()].map((x) => x.size)),
      clock: size('clock'), dates: size('dates'), wide: size('wide'), genres: size('genres'), moods: size('moods'), from: size('from'), systems: size('systems'), decades: size('decades'), letters: size('letters'), spread: [...(sums.gh ? sums.gh.values() : [])].filter((v) => v >= 10).length, series: [...(sums.series ? sums.series.values() : [])].filter((v) => v >= 3).length, fan: most('series'),
      favs: (P.favs || []).length, cols: (P.collections || []).length, plan: Object.keys(P.plan || {}).length, plandone: Object.values(P.plan || {}).filter((x) => x.s === 'done').length, notes: Object.keys(P.gameNotes || {}).length, wishes: (P.wishes || []).length });
    if ([...wk.values()].includes(127)) yes('week'); if ([...nights.values()].includes(31)) yes('allnight'); if (sets.jan && [...sets.jan].some((y) => sets.dec && sets.dec.has(y))) yes('bookends'); if (most('full') >= 3) yes('full');
    let have = 0, high = 0; for (const [id, , , at] of KINDS) { if (id === 'all' || id === 'shiny') continue; const t = step(out[id], at); if (t) have++; if (t >= 5) high++; } out.all = have; out.shiny = high;
    return out;
  }
  const list = () => { const c = count(); return KINDS.map(([id, name, what, at, say, group]) => { const v = c[id], tier = step(v, at), once = at.length === 1, end = tier === at.length; return { id, name, what, group, v, tier, at, once, end, cls: once && tier ? 'f' : tier, now: say(v), next: end ? 0 : at[tier], want: end ? '' : say(at[tier]), part: end ? 1 : Math.min(1, v / at[tier]) }; }); };
  const stepName = (b) => (b.once ? 'Earned' : TIERS[b.tier - 1]);

  function open() {
    const l = list(), have = l.filter((b) => b.tier), up = (s) => s[0].toUpperCase() + s.slice(1), games = lEvery().filter((g) => !lHid(g)).map((g) => [g, of(g)]).filter((x) => x[1].tier).sort((a, b) => b[1].tier - a[1].tier || lTime(b[0]) - lTime(a[0]) || b[0].earned - a[0].earned);
    const by = TIERS.map((t, i) => [t, games.filter((x) => x[1].tier === i + 1).length]).reverse().filter((x) => x[1]), rank = (a, b) => b.tier / b.at.length - a.tier / a.at.length || b.part - a.part;
    const one = (b) => `<li class="${b.tier ? '' : 'gb0'}">${art(b.what, b.cls, 'big')}<div><b>${esc(b.name)}${b.tier ? ` <small>${stepName(b)}</small>` : ''}</b>${b.once ? `<span>${esc(up(b.now))}</span>` : `<span>${b.v >= 1 ? esc(up(b.now)) : 'Not started yet'}</span>${b.end ? '<small>The highest step</small>' : `<i class="lprog"><i style="width:${Math.round(b.part * 100)}%"></i></i><small>${TIERS[b.tier]}: ${esc(b.want)}</small>`}`}</div></li>`;
    const sec = (name, body, more = '') => `<section data-g="${esc(name)}"><h3>${esc(name)}${more ? ` <small>${more}</small>` : ''}</h3>${body}</section>`, near = l.filter((b) => !b.end && !b.once && b.part >= 0.5 && b.id !== 'all' && b.id !== 'shiny').sort((a, b) => b.part - a.part).slice(0, 6);
    const chips = ['All', ...(near.length ? ['Almost there'] : []), 'Game mastery', ...GROUPS.map(([g]) => g)], pts = TIERS.map((t, i) => [i + 1, t, have.filter((b) => !b.once && b.tier === i + 1).length]).reverse().filter((x) => x[2]), moments = have.filter((b) => b.once).length;
    const m = lModal('gbwin', 'Your badges', `<button class="lx" data-close aria-label="Close">×</button><h2>Your badges</h2><p class="meta">${have.length} of ${l.length} earned. Most have eight steps: ${TIERS.join(', ')}.</p>
      <div class="gbsum">${pts.map(([i, t, k]) => `<span>${art('medal', i)}<b>${k}</b> ${t}</span>`).join('')}${moments ? `<span>${art('spark', 'f')}<b>${moments}</b> special</span>` : ''}</div>
      <div class="gbchips" role="group" aria-label="Which badges">${chips.map((c, i) => `<button type="button" class="lchip${i ? '' : ' on'}" data-chip="${esc(c)}" aria-pressed="${!i}">${esc(c)}</button>`).join('')}</div>
      ${near.length ? sec('Almost there', `<ul class="gbs">${near.map(one).join('')}</ul>`) : ''}
      ${sec('Game mastery', `<p class="meta">Every game has its own, by hours or by achievements, whichever is further.${by.length ? ' You have ' + by.map(([t, k]) => `${k} ${t}`).join(', ') + '.' : ''}</p>
      <div class="gbg">${games.slice(0, 24).map(([g, x]) => `<button type="button" data-open="${esc(g.key)}">${art('medal', x.tier)}<span><b>${esc(g.name)}</b><small>${x.name}</small></span></button>`).join('') || '<p class="meta">Play a game for an hour to get your first one.</p>'}</div>${games.length > 24 ? `<p class="meta">And ${n(games.length - 24)} more. A game's page shows its mastery.</p>` : ''}`)}
      ${GROUPS.map(([g]) => { const x = l.filter((b) => b.group === g); return sec(g, `<ul class="gbs">${x.sort(rank).map(one).join('')}</ul>`, `${x.filter((b) => b.tier).length} of ${x.length}`); }).join('')}`);
    m.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => { m.close(); go('lib'); lOpen(b.dataset.open); });
    m.querySelectorAll('[data-chip]').forEach((b) => b.onclick = () => { m.querySelectorAll('[data-chip]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); m.querySelectorAll('section[data-g]').forEach((x) => { x.hidden = b.dataset.chip !== 'All' && x.dataset.g !== b.dataset.chip; }); m.querySelector('.mbox').scrollTop = 0; });
    m.querySelector('.lx').focus();
  }

  let soon = 0;
  const SET = 2;   // which set of badges you've been told about: with a new set, what you have in it isn't news
  /** After the library changed: is there a new one? The first time, what you have is only written down. */
  function changed() {
    clearTimeout(soon);
    soon = setTimeout(() => {
      if (!S.lib.games.length || document.hidden) return;
      const l = list(), was = S.prefs.badges, now = { ...(was || {}), '#': SET }, news = l.filter((b) => b.tier > (now[b.id] || 0)), set = !!was && was['#'] !== SET;
      if (!news.length && !set) return;
      for (const b of news) now[b.id] = b.tier;
      setPref({ badges: now });
      if (set) toastMsg(`There are ${l.length} badges now, and you have ${l.filter((b) => b.tier).length} of them already`);
      else if (was) toastMsg(news.length === 1 ? `New badge: ${news[0].name}${news[0].once ? '' : `, ${stepName(news[0])}`}` : `${news.length} new badges: ${news.slice(0, 3).map((b) => b.name).join(', ')}${news.length > 3 ? ' and more' : ''}`);
    }, 1500);
  }
  window.Badges = { of, art, open, changed, list, count, TIERS };
})();
