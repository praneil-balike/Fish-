// Two independent draws favor the lower end without making ordinary asks
// instant. Speed changes the shape of the distribution, not its 10–60s bounds.
export function sampleBotDelay(kind, config, random) {
  const ranges = {
    active: config.askDelayRangeMs,
    obvious: config.obviousReaskDelayRangeMs,
    declaration: config.declarationDelayRangeMs,
    counter: config.counterDelayRangeMs,
    mapping: config.mappingDelayRangeMs,
    forced: config.forcedDelayRangeMs,
    inherit: config.inheritDelayRangeMs
  };
  const range = ranges[kind];
  if (!range) throw new Error('Unknown bot decision pace.');
  const draw = Math.min(random(), random()) ** config.speedBias;
  return Math.round(range[0] + (range[1] - range[0]) * draw);
}
