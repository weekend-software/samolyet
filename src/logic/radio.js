// Pure radio notification logic — no DOM dependency.
(function () {
  const TOWERS = ['NTK-51', 'KLM-204', 'RAL-77', 'VOR-88', 'GCS-12', 'KTB-34'];
  const CALLSIGNS = ['AX-512-F', 'N7342', 'SAM-7', 'BLUE-9', 'JOE-118', 'TIGER-3', 'FOX-22'];
  const INSTRUCTIONS = [
    'please proceed to closest airport',
    'hold at altitude 150m',
    'proceed to next ring',
    'report your position',
    'stand by for further instructions',
    'maintain current heading'
  ];

  function generateMessage(rng) {
    rng = rng || Math.random;
    const callsign = CALLSIGNS[Math.floor(rng() * CALLSIGNS.length)];
    const tower = TOWERS[Math.floor(rng() * TOWERS.length)];
    const instruction = INSTRUCTIONS[Math.floor(rng() * INSTRUCTIONS.length)];
    return `${callsign}, this is radio tower ${tower}, ${instruction}`;
  }

  globalThis.Radio = {
    generateMessage: generateMessage,
    TOWERS: TOWERS,
    CALLSIGNS: CALLSIGNS,
    INSTRUCTIONS: INSTRUCTIONS
  };
})();
