import { describe, expect, it } from 'vitest';
import golden from './columnPlan.golden.json';
import {
  INVOICE_PLAN_SPEC,
  lineItemGridDefaultFloor,
  lineItemGridBaseNeed,
  solveLineItemGridColumnPlan,
  type LineItemGridColumnPlan,
  type LineItemGridPlanInput,
} from './columnPlan';

type GoldenPlan = LineItemGridColumnPlan;
const goldenPlans = golden.plans as unknown as Record<string, Record<string, GoldenPlan>>;
const goldenSeq = golden.seq as unknown as Record<string, Record<string, GoldenPlan | GoldenPlan[]>>;

const COMPARED = [
  'W', 'tier', 'rung', 'dsDefault', 'labelled', 'gutterActions', 'residual', 'headers', 'merged', 'actionsW',
  'need', 'chips', 'chipLines', 'widths', 'applied', 'descW', 'chipStripW', 'rowHeight', 'lines', 'pins', 'order',
] as const;

function inputFrom(plan: GoldenPlan, width: number): LineItemGridPlanInput {
  return {
    spec: INVOICE_PLAN_SPEC,
    containerWidth: width,
    scrollGutter: golden.gutter,
    work: plan.work,
    mismatch: plan.mismatch,
    present: (plan as unknown as { catchweight: boolean }).catchweight ? ['catchweightQuantity'] : [],
  };
}

function expectMatches(actual: GoldenPlan, expected: GoldenPlan): void {
  for (const key of COMPARED) {
    expect(actual[key], key).toEqual(expected[key]);
  }
  expect([...actual.visible].sort()).toEqual([...expected.visible].sort());
}

function replay(steps: GoldenPlan[]): GoldenPlan[] {
  let previous: GoldenPlan | null = null;
  return steps.map((step) => {
    previous = solveLineItemGridColumnPlan(inputFrom(step, step.W), previous);
    return previous;
  });
}

describe('solveLineItemGridColumnPlan golden reproduction', () => {
  for (const fixture of golden.fixtures) {
    for (const width of golden.widths) {
      it(`${fixture} @ ${width}`, () => {
        const expected = goldenPlans[fixture][String(width)];
        expectMatches(solveLineItemGridColumnPlan(inputFrom(expected, width), null), expected);
      });
    }

    it(`${fixture} hysteresis and boundary sequences`, () => {
      const seq = goldenSeq[fixture];
      const hysteresis = seq.h428_426_428 as GoldenPlan[];
      const [first, second, third] = replay(hysteresis);
      expectMatches(first, hysteresis[0]);
      expectMatches(second, hysteresis[1]);
      expectMatches(third, hysteresis[2]);

      const widening = seq.h426_452 as GoldenPlan;
      expectMatches(solveLineItemGridColumnPlan(inputFrom(widening, 452), second), widening);

      const boundary = seq.b800_801 as GoldenPlan[];
      const boundaryPlans = replay(boundary);
      boundaryPlans.forEach((plan, index) => expectMatches(plan, boundary[index]));

      const roundTrip = seq.h700_640_700 as GoldenPlan[];
      replay(roundTrip).forEach((plan, index) => expectMatches(plan, roundTrip[index]));
    });
  }
});

describe('solveLineItemGridColumnPlan invariants', () => {
  const baseInput = {
    spec: INVOICE_PLAN_SPEC,
    work: [],
    mismatch: false,
    present: ['catchweightQuantity'],
  } as const;

  it('places every field exactly once across a dense width sweep', () => {
    for (let width = 200; width <= 1500; width += 7) {
      const plan = solveLineItemGridColumnPlan({ ...baseInput, containerWidth: width });
      const visible = new Set(plan.visible);
      const chips = new Set(plan.chips);
      for (const field of ['itemNumber', 'itemName', 'catchweightQuantity', 'extendedPrice', 'glCode']) {
        expect((visible.has(field as never) ? 1 : 0) + (chips.has(field as never) ? 1 : 0), `${field}@${width}`).toBe(1);
      }
    }
  });

  it('uses the design-system default exactly when its own floor fits', () => {
    const floor = lineItemGridDefaultFloor(INVOICE_PLAN_SPEC, { present: ['catchweightQuantity'] });
    expect(solveLineItemGridColumnPlan({ ...baseInput, containerWidth: floor }).dsDefault).toBe(true);
    expect(solveLineItemGridColumnPlan({ ...baseInput, containerWidth: floor - 1 }).dsDefault).toBe(false);
  });

  it('reports a floor tier below the base need', () => {
    const plan = solveLineItemGridColumnPlan({ ...baseInput, containerWidth: lineItemGridBaseNeed(INVOICE_PLAN_SPEC) - 1 });
    expect(plan.tier).toBe('Floor · pane scrolls');
  });

  it('rejects negative or non-finite widths', () => {
    expect(() => solveLineItemGridColumnPlan({ ...baseInput, containerWidth: -1 })).toThrow(RangeError);
    expect(() => solveLineItemGridColumnPlan({ ...baseInput, containerWidth: Number.NaN })).toThrow(RangeError);
  });
});

describe('solveLineItemGridColumnPlan: supported range 200 to 1200 px in 100 px steps', () => {
  const widths = [200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200];
  const fields = ['itemNumber', 'itemName', 'quantity', 'uom', 'unitPrice', 'extendedPrice', 'glCode'];
  const variants = [
    { name: 'clean', work: [] as string[], mismatch: false, present: [] as string[] },
    { name: 'catch weight', work: [], mismatch: false, present: ['catchweightQuantity'] },
    { name: 'every field carrying work plus a mismatch', work: [...fields, 'catchweightQuantity'], mismatch: true, present: ['catchweightQuantity'] },
  ];

  for (const variant of variants) {
    it(`never scrolls sideways and places every field once (${variant.name})`, () => {
      for (const width of widths) {
        const plan = solveLineItemGridColumnPlan({ spec: INVOICE_PLAN_SPEC, containerWidth: width, ...variant });
        expect(plan.residual, `residual @${width}`).toBe(false);
        expect(plan.tier, `tier @${width}`).not.toMatch(/Floor|Residual/);
        const placed = [...fields, ...variant.present];
        for (const id of placed) {
          const column = id === 'uom' && plan.merged ? 'quantity' : id;
          const places = (plan.visible.includes(column) ? 1 : 0) + (plan.chips.includes(column) ? 1 : 0);
          expect(places, `${id} @${width}`).toBe(1);
        }
        const used = plan.visible.reduce((sum, id) => sum + plan.applied[id], 0);
        expect(used, `applied widths @${width}`).toBeLessThanOrEqual(width);
      }
    });
  }

  it('is monotonic: a wider container never shows fewer tabular columns than a narrower one', () => {
    let previous = 0;
    for (const width of widths) {
      const plan = solveLineItemGridColumnPlan({ spec: INVOICE_PLAN_SPEC, containerWidth: width, work: [], mismatch: false });
      expect(plan.visible.length, `@${width}`).toBeGreaterThanOrEqual(previous);
      previous = plan.visible.length;
    }
  });
});
