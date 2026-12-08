    // =========================================================================
    // 3. BUILT-IN SONGS & CHART GENERATOR
    // =========================================================================
    function generateBuiltInChart(bpm, durationSec, style = 'bopeebo', difficulty = 'normal') {
      const notes = [];
      const beatMs = (60 / bpm) * 1000;
      const stepDiv = difficulty === 'easy' ? 1 : difficulty === 'hard' ? 4 : 2;
      const stepMs = beatMs / stepDiv;
      const totalSteps = Math.floor(((durationSec - 3) * 1000) / stepMs);
      const measureSteps = 4 * stepDiv;

      for (let s = 4 * stepDiv; s < totalSteps; s++) {
        const measureIdx = Math.floor(s / measureSteps);
        const stepInMeasure = s % measureSteps;
        const side = measureIdx % 2; // Call & Response between Opponent (0) and Player (1)

        if (difficulty === 'easy' && stepInMeasure % 2 !== 0) continue;
        if (difficulty === 'normal' && stepInMeasure % 2 !== 0 && (measureIdx + s) % 3 !== 0) continue;
        if (difficulty === 'hard' && (s % 5 === 0)) continue;

        const lane = (s + measureIdx * (style === 'fresh' ? 3 : 1)) % 4;
        const sustain = (stepInMeasure === measureSteps - 2 && difficulty !== 'hard') ? Math.round(stepMs * 1.5) : 0;
        notes.push({
          time: Math.round(s * stepMs),
          lane,
          side,
          sustain
        });
      }
      return notes;
    }

    function generateHardLevelChart(level = 40, duration = 52, bpm = 175, random = Math.random) {
      if (!Number.isInteger(level) || level < 1 || level > 99) {
        throw new RangeError('Hard chart level must be an integer from 1 to 99.');
      }
      if (!Number.isInteger(duration) || duration < 1 || duration > 150) {
        throw new RangeError('Hard chart length must be an integer from 1 to 150 seconds.');
      }
      const beat = 60000 / bpm;
      const stepMs = beat / 4;
      const durationMs = duration * 1000;
      const startMs = Math.min(beat * 4, durationMs * 0.2);
      const endMs = durationMs - Math.min(2000, durationMs * 0.2);
      const turnSteps = Math.min(16, Math.max(1, Math.floor((endMs - startMs) / stepMs / 2)));
      const difficulty = (level - 1) / 98;
      const notes = [];
      const laneEnds = [[-1, -1, -1, -1], [-1, -1, -1, -1]];
      const lastLane = [-1, -1];
      for (let step = 0; startMs + step * stepMs < endMs; step++) {
        const side = Math.floor(step / turnSteps) % 2;
        const probability = step % 4 === 0 ? 1 : step % 2 === 0 ? 0.25 + difficulty * 0.75 : 0.05 + difficulty * 0.85;
        if (random() >= probability) continue;

        const time = Math.round(startMs + step * stepMs);
        const available = [0, 1, 2, 3].filter(lane => laneEnds[side][lane] < time);
        const heldCount = 4 - available.length;
        const maxNotes = Math.min(available.length, 3 - heldCount);
        if (maxNotes <= 0) continue;

        const alternatives = available.filter(lane => lane !== lastLane[side]);
        const firstLane = alternatives.length ? alternatives[Math.floor(random() * alternatives.length)] : available[0];
        available.splice(available.indexOf(firstLane), 1);
        const remaining = Math.floor(endMs - time);
        const sustain = step % 4 === 0 && heldCount === 0 && remaining >= stepMs && random() < 0.12
          ? Math.min(Math.round(beat * 1.5), remaining) : 0;
        notes.push({ time, lane: firstLane, side, sustain });
        laneEnds[side][firstLane] = time + sustain;
        lastLane[side] = firstLane;

        if (maxNotes > 1 && random() < 0.03 + difficulty * 0.37) {
          const lane = available[Math.floor(random() * available.length)];
          notes.push({ time, lane, side, sustain: 0 });
          laneEnds[side][lane] = time;
        }
      }
      return {
        id: 'hard-auto-' + Date.now(), title: 'Overdrive Hellscape (HARD)', artist: 'Web Synth',
        opponent: 'Daddy Dearest', category: 'Custom Mods', difficultyNum: level, difficultyName: 'Hard',
        bpm, duration, mediaType: 'synth', style: 'overdrive',
        synthSeed: Math.floor(random() * 0x100000000), notes
      };
    }

    function createGeneratedBuiltInSong(id, title, level, duration, bpm, arrangement, seed, difficultyName = 'Insane') {
      let state = seed;
      const random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 0x100000000;
      };
      return {
        ...generateHardLevelChart(level, duration, bpm, random),
        id, title, category: 'Default Songs', difficultyName,
        synthArrangement: arrangement, synthSeed: seed
      };
    }

    function generateLadderBuiltInChart(bpm, durationSec) {
      const ladder = [0, 1, 2, 3, 2, 1];
      const stepMs = 15000 / bpm;
      const totalSteps = Math.floor(durationSec * 1000 / stepMs);
      return Array.from({ length: totalSteps }, (_, step) => {
        return {
          time: Math.round(step * stepMs),
          lane: ladder[step % ladder.length],
          side: 1,
          sustain: 0
        };
      });
    }

    const BUILT_IN_SONGS = [
      {
        id: 'builtin-bopeebo',
        title: 'Bopeebo Funk',
        artist: 'Kawai Sprite (Web Synth)',
        opponent: 'Daddy Dearest',
        category: 'Week 1',
        difficultyNum: 12,
        difficultyName: 'Normal',
        bpm: 120,
        duration: 48,
        mediaType: 'synth',
        style: 'bopeebo',
        synthArrangement: 'bopeebo',
        synthSeed: 12,
        notes: generateBuiltInChart(120, 48, 'bopeebo', 'normal')
      },
      {
        id: 'builtin-spookeez',
        title: 'Spookeez Night',
        artist: 'Kawai Sprite (Web Synth)',
        opponent: 'Skid & Pump',
        category: 'Week 2',
        difficultyNum: 24,
        difficultyName: 'Normal',
        bpm: 150,
        duration: 54,
        mediaType: 'synth',
        style: 'fresh',
        synthArrangement: 'spookeez',
        synthSeed: 71,
        notes: generateBuiltInChart(150, 54, 'fresh', 'normal')
      },
      {
        id: 'builtin-dad-battle',
        title: 'Dad Battle Overdrive',
        artist: 'Kawai Sprite (Web Synth)',
        opponent: 'Daddy Dearest',
        category: 'Week 1',
        difficultyNum: 38,
        difficultyName: 'Hard',
        bpm: 180,
        duration: 60,
        mediaType: 'synth',
        style: 'dad',
        synthArrangement: 'dadbattle',
        synthSeed: 135,
        notes: generateBuiltInChart(180, 60, 'dad', 'normal')
      },
      createGeneratedBuiltInSong('builtin-warmup-groove', 'Warmup Groove', 10, 60, 110, 'bopeebo', 101, 'Easy'),
      { ...createGeneratedBuiltInSong('builtin-neon-steps', 'Neon Steps', 20, 60, 120, 'spookeez', 202, 'Easy'), opponent: 'Skid & Pump' },
      createGeneratedBuiltInSong('builtin-midnight-pulse', 'Midnight Pulse', 30, 60, 130, 'dadbattle', 303, 'Normal'),
      createGeneratedBuiltInSong('builtin-rhythm-rush', 'Rhythm Rush', 40, 60, 140, 'bopeebo', 404, 'Normal'),
      { ...createGeneratedBuiltInSong('builtin-circuit-breaker', 'Circuit Breaker', 50, 60, 150, 'spookeez', 505, 'Hard'), opponent: 'Skid & Pump' },
      createGeneratedBuiltInSong('builtin-voltage-shift', 'Voltage Shift', 60, 60, 155, 'dadbattle', 606, 'Hard'),
      createGeneratedBuiltInSong('builtin-hyperdrive', 'Hyperdrive', 70, 60, 160, 'bopeebo', 707, 'Insane'),
      {
        id: 'builtin-ladder-climb',
        title: 'Ladder Climb',
        artist: 'Kawai Sprite (Web Synth)',
        opponent: 'Daddy Dearest',
        category: 'Default Songs',
        difficultyNum: 75,
        difficultyName: 'Insane',
        bpm: 175,
        duration: 72,
        mediaType: 'synth',
        style: 'overdrive',
        synthArrangement: 'dadbattle',
        synthSeed: 7501,
        notes: generateLadderBuiltInChart(175, 72)
      },
      createGeneratedBuiltInSong('builtin-night-shift', 'Night Shift', 48, 62, 166, 'bopeebo', 149, 'Hard'),
      createGeneratedBuiltInSong('builtin-static-rush', 'Static Rush', 50, 66, 174, 'spookeez', 274, 'Hard'),
      createGeneratedBuiltInSong('builtin-aftershock', 'Aftershock', 53, 70, 182, 'dadbattle', 412, 'Hard'),
      createGeneratedBuiltInSong('builtin-neon-mayhem', 'Neon Mayhem', 80, 72, 190, 'bopeebo', 117),
      createGeneratedBuiltInSong('builtin-phantom-panic', 'Phantom Panic', 90, 78, 210, 'spookeez', 233),
      createGeneratedBuiltInSong('builtin-final-frenzy', 'Final Frenzy', 99, 90, 230, 'dadbattle', 381)
    ];

    AppState.activeSong = JSON.parse(JSON.stringify(BUILT_IN_SONGS[0]));

