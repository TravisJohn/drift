/** Original beginner material. These are fictional ship-maintenance records. */
export const paretoLesson = {
  title: 'Reading a Pareto chart',
  dataset: 'Ship maintenance · last 7 days · simulated data',
  faults: [
    { id: 'sensors', label: 'Sensor', count: 44 },
    { id: 'cooling', label: 'Cooling', count: 24 },
    { id: 'comms', label: 'Comms', count: 16 },
    { id: 'power', label: 'Power', count: 10 },
    { id: 'airlocks', label: 'Airlock', count: 6 },
  ],
  steps: [
    {
      title: 'Read the bars',
      focus: 'bars',
      message:
        'Hello. Let’s read this display together. Each bar is a type of fault. Its height tells you how many incidents were recorded. Use the left axis: sensor faults occurred 44 times this week.',
    },
    {
      title: 'Notice the order',
      focus: 'order',
      message:
        'Follow the bars from left to right. They are arranged from most frequent to least frequent. Sensors come first, then cooling. A Pareto chart helps you see which categories account for the largest share of a total.',
    },
    {
      title: 'Follow the running total',
      focus: 'line',
      message:
        'The amber line uses the right axis. It adds up the share of incidents as you move along. Sensors account for 44%; adding cooling brings the total to 68%. The line finishes at 100%. Your data does not have to follow an exact 80/20 split.',
    },
  ],
  question: 'Which two fault types have the most incidents?',
  activityIntro:
    'Your turn. Select two bars, then check your answer. You can take your time or ask for a hint.',
  hint: 'Compare bar heights using the left axis. Look for the two tallest bars. The amber line can then show their combined share.',
  retry:
    'Take another look at the heights. One of the two most frequent categories is missing from your selection. You can change either selection and try again.',
  success:
    'Exactly. Sensors and cooling account for 68 of the 100 incidents: 68%. The second point on the amber line shows that combined share. Frequency is useful for prioritising an investigation; this chart alone does not tell you which fault is most dangerous or expensive.',
} as const;

export function cumulativeShares(counts: readonly number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (
    !counts.length ||
    counts.some((count) => !Number.isFinite(count) || count < 0) ||
    total <= 0
  ) {
    throw new Error('Pareto counts must be finite, non-negative and have a positive total');
  }
  let running = 0;
  return counts.map((count) => ((running += count) / total) * 100);
}

export function correctParetoSelection(selected: ReadonlySet<string>): boolean {
  const top = [...paretoLesson.faults].sort((a, b) => b.count - a.count).slice(0, 2);
  return selected.size === 2 && top.every((fault) => selected.has(fault.id));
}
