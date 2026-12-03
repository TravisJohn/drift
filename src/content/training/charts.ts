/** Original introductory lessons. Every observation is fictional ship data. */
export interface PlotSeries {
  id: string;
  label: string;
  points: readonly (readonly [number, number])[];
  amber?: boolean;
  dotsOnly?: boolean;
  dashed?: boolean;
}

export type LearningChart =
  | {
      kind: 'learning-curve' | 'roc' | 'precision-recall' | 'residual' | 'calibration';
      xLabel: string;
      yLabel: string;
      xMax: number;
      yMin: number;
      yMax: number;
      series: readonly PlotSeries[];
      reference?: 'diagonal' | 'zero' | 'prevalence';
      prevalence?: number;
      percent?: boolean;
    }
  | {
      kind: 'confusion' | 'correlation';
      rows: readonly string[];
      columns: readonly string[];
      values: readonly (readonly number[])[];
    }
  | {
      kind: 'box';
      groups: readonly {
        label: string;
        low: number;
        q1: number;
        median: number;
        q3: number;
        high: number;
        outliers: readonly number[];
      }[];
    }
  | { kind: 'importance'; features: readonly { label: string; value: number }[] };

export interface ChartLesson {
  id: string;
  name: string;
  purpose: string;
  chartTitle: string;
  dataset: string;
  chart: LearningChart;
  steps: readonly { title: string; message: string; focus?: string }[];
  question: string;
  options: readonly { id: string; text: string }[];
  correct: string;
  hint: string;
  retry: string;
  success: string;
}

export const chartLessons: readonly ChartLesson[] = [
  {
    id: 'learning-curve',
    name: 'Learning curve',
    purpose: 'See how training and validation errors change as a model gets more examples.',
    chartTitle: 'Engine fault model / error versus training records',
    dataset: 'Simulated engine telemetry · validation records held apart from training',
    chart: {
      kind: 'learning-curve',
      xLabel: 'Training records',
      yLabel: 'Error (%) · lower is better',
      xMax: 1000,
      yMin: 0,
      yMax: 40,
      series: [
        {
          id: 'training',
          label: 'Training error',
          points: [
            [100, 26],
            [300, 19],
            [500, 14],
            [750, 12],
            [1000, 11],
          ],
        },
        {
          id: 'validation',
          label: 'Validation error (dashed)',
          amber: true,
          dashed: true,
          points: [
            [100, 39],
            [300, 32],
            [500, 27],
            [750, 25],
            [1000, 24],
          ],
        },
      ],
    },
    steps: [
      {
        title: 'First, read the axes',
        focus: 'training',
        message:
          'Across means more training records. Up means more errors. The green line measures mistakes on records the model trained on; it falls from 26% to 11%.',
      },
      {
        title: 'Find the second line',
        focus: 'validation',
        message:
          'The dashed amber line measures error on separate validation records. At 1,000 training records it is 24%, while training error is 11%. A model must work on records it has not trained on.',
      },
      {
        title: 'Look at the gap',
        message:
          'Both errors improve, but the gap stays large. That suggests the model fits its training records better than new records: a possible overfitting signal. This curve alone does not prove the cause.',
      },
    ],
    question: 'The error gap stays large. What should we investigate?',
    options: [
      { id: 'gap', text: 'Possible overfitting to training records' },
      { id: 'perfect', text: 'Proof that the model is perfect' },
      { id: 'count', text: 'The number of faults on the ship' },
    ],
    correct: 'gap',
    hint: 'Compare the two lines at the same number of training records.',
    retry:
      'Read the error gap rather than just the downward trend. Which answer explains much better performance on training records?',
    success:
      'Yes. At 1,000 records the errors are 11% and 24%: a 13 percentage-point gap. Investigate overfitting and whether training and validation data are comparable; the plot is a clue, not a diagnosis.',
  },
  {
    id: 'confusion-matrix',
    name: 'Confusion matrix',
    purpose: 'See which predictions are correct and which kinds of mistakes a classifier makes.',
    chartTitle: 'Hazard detector / 100 scanned sectors',
    dataset: 'Simulated scans · rows are actual conditions · columns are predictions',
    chart: {
      kind: 'confusion',
      rows: ['Normal', 'Hazard'],
      columns: ['Normal', 'Hazard'],
      values: [
        [86, 4],
        [2, 8],
      ],
    },
    steps: [
      {
        title: 'Read a row, then a column',
        message:
          'Rows show what was actually present. Columns show what the detector predicted. The top-left cell is 86 normal sectors correctly predicted as normal.',
      },
      {
        title: 'Find the missed hazards',
        focus: 'missed',
        message:
          'The bottom-left cell is 2. Those sectors actually contained hazards, but the detector predicted normal. These are missed hazards, also called false negatives.',
      },
      {
        title: 'Separate the mistakes',
        message:
          'The top-right 4 are false alarms: normal sectors predicted as hazards. The diagonal cells, 86 and 8, are correct. A total accuracy can hide the difference between a false alarm and a missed hazard.',
      },
    ],
    question: 'How many hazards did the detector miss?',
    options: [
      { id: 'false-alarm', text: '4 — normal sectors flagged as hazards' },
      { id: 'missed', text: '2 — hazards predicted as normal' },
      { id: 'detected', text: '8 — hazards correctly detected' },
    ],
    correct: 'missed',
    hint: 'Use the Actual Hazard row and the Predicted Normal column.',
    retry:
      'A missed hazard is an actual hazard called normal. Follow that row and column to their intersection.',
    success:
      'Correct: 2 missed hazards. The 4 in the opposite corner are false alarms, and the 8 on the diagonal are detected hazards. The direction of the axes matters.',
  },
  {
    id: 'roc',
    name: 'ROC curve',
    purpose:
      'See the trade-off between catching positives and false alarms as a threshold changes.',
    chartTitle: 'Debris warning model / threshold sweep',
    dataset: 'Simulated debris classification · each operating point uses a different threshold',
    chart: {
      kind: 'roc',
      xLabel: 'False positive rate',
      yLabel: 'True positive rate',
      xMax: 1,
      yMin: 0,
      yMax: 1,
      percent: true,
      reference: 'diagonal',
      series: [
        {
          id: 'model',
          label: 'Detector across thresholds',
          points: [
            [0, 0],
            [0.05, 0.4],
            [0.1, 0.65],
            [0.2, 0.85],
            [0.5, 0.96],
            [1, 1],
          ],
        },
      ],
    },
    steps: [
      {
        title: 'Read the two rates',
        message:
          'Up is the share of real debris hazards caught: the true positive rate. Right is the share of safe scans incorrectly flagged: the false positive rate. Both range from 0% to 100%.',
      },
      {
        title: 'Look toward the top left',
        message:
          'At the 20% false-positive point, this model catches 85% of real hazards. Top left combines more detections with fewer false alarms. The dashed diagonal is the random-ranking reference.',
      },
      {
        title: 'Choose a trade-off',
        message:
          'Moving along the curve changes the classification threshold. Catching more hazards usually brings more false alarms. ROC does not directly tell you what fraction of the warnings are real hazards.',
      },
    ],
    question: 'Which corner combines more detections with fewer false alarms?',
    options: [
      { id: 'right', text: 'Bottom right' },
      { id: 'left', text: 'Top left' },
      { id: 'bottom', text: 'Bottom left' },
    ],
    correct: 'left',
    hint: 'You want a high true positive rate and a low false positive rate.',
    retry: 'Read each axis separately: more detections is up; fewer false alarms is left.',
    success:
      'Top left. Up means catching more actual hazards; left means flagging fewer safe scans. A real operating point still depends on the cost of each kind of mistake.',
  },
  {
    id: 'precision-recall',
    name: 'Precision–recall curve',
    purpose: 'See how many positives are found and how trustworthy the positive predictions are.',
    chartTitle: 'Rare distress beacon detector / threshold sweep',
    dataset: 'Simulated beacons · 10% of transmissions are real distress calls',
    chart: {
      kind: 'precision-recall',
      xLabel: 'Recall · real calls found',
      yLabel: 'Precision · warnings that are real',
      xMax: 1,
      yMin: 0,
      yMax: 1,
      percent: true,
      reference: 'prevalence',
      prevalence: 0.1,
      series: [
        {
          id: 'model',
          label: 'Detector across thresholds',
          points: [
            [0.1, 0.98],
            [0.3, 0.92],
            [0.5, 0.85],
            [0.7, 0.7],
            [0.9, 0.4],
            [1, 0.1],
          ],
        },
      ],
    },
    steps: [
      {
        title: 'Recall asks how many were found',
        message:
          'Recall runs across the bottom. At 90% recall, the detector has found 90% of the real distress calls. It does not mean 90% of its warnings are correct.',
      },
      {
        title: 'Precision asks whether a warning is real',
        message:
          'At that same point, precision is 40%. Of the warnings raised, 40% are real distress calls. Recall uses actual calls as its denominator; precision uses predicted calls.',
      },
      {
        title: 'Read the trade-off',
        message:
          'Here, finding nearly every distress call brings more false alarms and lowers precision. The dashed 10% line marks the positive share in this sample, a baseline reference for precision.',
      },
    ],
    question: 'At 90% recall, what does 40% precision mean?',
    options: [
      { id: 'warnings', text: '40% of raised warnings are real distress calls' },
      { id: 'missed', text: '40% of all real calls were missed' },
      { id: 'safe', text: '40% of safe messages were flagged' },
    ],
    correct: 'warnings',
    hint: 'Precision starts with the warnings the model raised, not with all actual calls.',
    retry: 'Ask: out of everything predicted positive, how much was actually positive?',
    success:
      'Yes. Precision of 40% means 40 in every 100 warnings are real calls at that operating point. Recall of 90% answers a different question: how many of the actual calls were found.',
  },
  {
    id: 'residual',
    name: 'Residual plot',
    purpose: 'Spot patterns in prediction errors that a single average error can hide.',
    chartTitle: 'Fuel estimate model / prediction errors',
    dataset: 'Simulated fuel runs · residual = actual use minus predicted use',
    chart: {
      kind: 'residual',
      xLabel: 'Predicted fuel use (L)',
      yLabel: 'Residual (L) · actual − predicted',
      xMax: 100,
      yMin: -20,
      yMax: 20,
      reference: 'zero',
      series: [
        {
          id: 'errors',
          label: 'One dot per fuel run',
          dotsOnly: true,
          points: [
            [10, -12],
            [20, -9],
            [30, -8],
            [40, -4],
            [50, -2],
            [60, 3],
            [70, 7],
            [80, 9],
            [90, 12],
          ],
        },
      ],
    },
    steps: [
      {
        title: 'A dot is one prediction error',
        message:
          'Across is predicted fuel use. Up or down is the residual: actual minus predicted use. A dot at +10 L means the ship used 10 L more than predicted.',
      },
      {
        title: 'Use the zero line',
        message:
          'Above zero means underprediction; actual use was higher. Below zero means overprediction. The dashed amber zero line is where predictions would match the actual values.',
      },
      {
        title: 'Look for a pattern',
        message:
          'The dots rise from negative to positive. The model overpredicts smaller runs and underpredicts larger runs. This pattern suggests something systematic is being missed, rather than errors scattered evenly around zero.',
      },
    ],
    question: 'A residual of +12 L means what?',
    options: [
      { id: 'over', text: 'The model predicted 12 L too much' },
      { id: 'exact', text: 'The prediction was exact' },
      { id: 'under', text: 'Actual use was 12 L above the prediction' },
    ],
    correct: 'under',
    hint: 'The definition on the chart is actual minus predicted.',
    retry: 'A positive value means actual use is greater than predicted use.',
    success:
      'Correct. A +12 L residual means actual fuel use exceeded the prediction by 12 L: the model underpredicted. Always check how the residual is defined; some tools reverse the sign.',
  },
  {
    id: 'box',
    name: 'Box plot',
    purpose:
      'Compare a typical value, spread and unusual observations without seeing every record.',
    chartTitle: 'Drone repair times / two service bays',
    dataset: 'Simulated repairs · minutes · Tukey whiskers (within 1.5 × IQR)',
    chart: {
      kind: 'box',
      groups: [
        { label: 'Bay A', low: 12, q1: 20, median: 28, q3: 36, high: 48, outliers: [70] },
        { label: 'Bay B', low: 18, q1: 26, median: 38, q3: 50, high: 65, outliers: [] },
      ],
    },
    steps: [
      {
        title: 'Find the middle mark',
        message:
          'The line inside each box is the median: half of the repair times are at or below it. Bay A has a median of 28 minutes; Bay B has a median of 38 minutes.',
      },
      {
        title: 'Read the box and whiskers',
        message:
          'The box spans the middle 50% of observations, from the first to the third quartile. These whiskers reach the most extreme observations still within 1.5 box-widths of the box; they are not always the minimum and maximum.',
      },
      {
        title: 'Notice the separate dot',
        message:
          'Bay A has an observation at 70 minutes beyond its upper whisker. It is flagged as an outlier by this rule. Unusual does not automatically mean wrong: it might be a difficult but real repair.',
      },
    ],
    question: 'Which bay has the lower median repair time?',
    options: [
      { id: 'a', text: 'Bay A — 28 minutes' },
      { id: 'b', text: 'Bay B — 38 minutes' },
      { id: 'outlier', text: 'The separate 70-minute dot is the median' },
    ],
    correct: 'a',
    hint: 'Compare the line inside each box, not the farthest dot or the whisker.',
    retry:
      'The median is the line inside the box. Lower time means faster at the middle of the distribution.',
    success:
      'Bay A: its median is 28 minutes, compared with 38 in Bay B. That compares the typical middle repair, but does not prove Bay A is faster for every repair or every repair type.',
  },
  {
    id: 'correlation',
    name: 'Correlation heatmap',
    purpose: 'Find pairs of numeric measurements that move together, without assuming causation.',
    chartTitle: 'Engine telemetry / Pearson correlations',
    dataset: 'Simulated telemetry · linear associations from −1 to +1',
    chart: {
      kind: 'correlation',
      rows: ['Thrust', 'Fuel', 'Temp'],
      columns: ['Thrust', 'Fuel', 'Temp'],
      values: [
        [1, 0.9, 0.3],
        [0.9, 1, 0.2],
        [0.3, 0.2, 1],
      ],
    },
    steps: [
      {
        title: 'Read a pair at an intersection',
        message:
          'Choose a row and a column. Thrust and fuel intersect at +0.90: when one is high, the other tends to be high in this sample. Numbers near zero mean a weak linear association.',
      },
      {
        title: 'Ignore the self-comparisons',
        message:
          'The diagonal is +1.00 because each measurement is compared with itself. The table is mirrored, so thrust versus fuel repeats fuel versus thrust. Look off the diagonal for relationships.',
      },
      {
        title: 'Keep the conclusion modest',
        message:
          'Thrust and fuel have the strongest off-diagonal correlation here. Correlation does not prove one causes the other. It can also miss curved relationships, even when two measurements are related.',
      },
    ],
    question: 'Which pair has the strongest off-diagonal correlation?',
    options: [
      { id: 'thrust-temp', text: 'Thrust and temperature (+0.30)' },
      { id: 'fuel', text: 'Thrust and fuel (+0.90)' },
      { id: 'self', text: 'Temperature with itself (+1.00)' },
    ],
    correct: 'fuel',
    hint: 'Exclude the diagonal. Compare the magnitudes of the other numbers.',
    retry:
      'A diagonal cell compares a measurement with itself. Look for the strongest pair of different measurements.',
    success:
      'Thrust and fuel: +0.90. They have a strong positive linear association in this sample. The display does not establish a causal relationship.',
  },
  {
    id: 'calibration',
    name: 'Calibration curve',
    purpose: 'Check whether predicted probabilities agree with how often events actually happen.',
    chartTitle: 'Shield failure risk / reliability diagram',
    dataset: 'Simulated held-out missions · each point summarises one probability bin',
    chart: {
      kind: 'calibration',
      xLabel: 'Mean predicted risk',
      yLabel: 'Observed failure share',
      xMax: 1,
      yMin: 0,
      yMax: 1,
      percent: true,
      reference: 'diagonal',
      series: [
        {
          id: 'observed',
          label: 'Observed frequency by risk bin',
          points: [
            [0.1, 0.05],
            [0.3, 0.15],
            [0.5, 0.3],
            [0.7, 0.45],
            [0.9, 0.7],
          ],
        },
      ],
    },
    steps: [
      {
        title: 'Read a group, not one mission',
        message:
          'Each point groups missions with similar predicted risks. Across is their mean predicted probability; up is the share that actually had a shield failure. This is not a timeline.',
      },
      {
        title: 'Compare with the diagonal',
        message:
          'On the dashed diagonal, predicted risk matches observed frequency. At the 70% predicted-risk point, only 45% actually failed. The point is below the line.',
      },
      {
        title: 'Name the mismatch',
        message:
          'Below the diagonal means predicted failure risk is higher than observed: overestimated risk. Above means risk is underestimated. Calibration describes probability agreement, not the model’s ranking ability.',
      },
    ],
    question: '70% predicted risk, 45% observed failures: what does it suggest?',
    options: [
      { id: 'over', text: 'The model overestimates risk for this bin' },
      { id: 'under', text: 'The model underestimates risk for this bin' },
      { id: 'perfect', text: 'The bin is perfectly calibrated' },
    ],
    correct: 'over',
    hint: 'Compare 70% predicted with 45% observed. Which is higher?',
    retry:
      'A perfectly calibrated bin would sit on the diagonal. Here, predicted risk is larger than the observed failure share.',
    success:
      'The risk is overestimated for this bin: 70% predicted versus 45% observed. More evidence and bin sample sizes would be needed to judge how stable that mismatch is.',
  },
  {
    id: 'importance',
    name: 'Feature importance',
    purpose:
      'See which inputs a model relies on, while separating usefulness from cause and direction.',
    chartTitle: 'Engine failure model / permutation importance',
    dataset: 'Simulated validation data · increase in prediction error after shuffling one input',
    chart: {
      kind: 'importance',
      features: [
        { label: 'Vibration', value: 12 },
        { label: 'Temperature', value: 8 },
        { label: 'Pressure', value: 4 },
        { label: 'Engine age', value: 1 },
      ],
    },
    steps: [
      {
        title: 'Read what the bar measures',
        message:
          'One input is shuffled while the others stay in place. The bar measures how much prediction error increases, in percentage points. A larger increase means disrupting that input hurts this model more.',
      },
      {
        title: 'Find the largest loss',
        message:
          'Shuffling vibration raises error by 12 percentage points, the largest increase here. This model relies strongly on vibration for these validation records.',
      },
      {
        title: 'Know what is missing',
        message:
          'Importance does not show whether higher vibration raises or lowers a prediction, and does not prove vibration causes failure. Related inputs can share or obscure importance. These bars describe this model and dataset.',
      },
    ],
    question: 'Which shuffled input hurts this model the most?',
    options: [
      { id: 'age', text: 'Engine age — 1 percentage point' },
      { id: 'vibration', text: 'Vibration — 12 percentage points' },
      { id: 'pressure', text: 'Pressure — 4 percentage points' },
    ],
    correct: 'vibration',
    hint: 'Look for the biggest increase in validation error after shuffling.',
    retry:
      'The longest bar means the greatest damage to prediction performance, not a larger physical measurement.',
    success:
      'Vibration: error rises by 12 percentage points when it is shuffled. That indicates reliance by this model; it gives neither a causal claim nor the direction of its predictions.',
  },
];
