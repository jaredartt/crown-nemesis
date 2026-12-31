import type { AtRule, Plugin, Rule } from 'postcss';

/** Writes every `:hover` style again for `[data-finger]` (src/input/finger.ts), outside any "mouse only" block. */
export const fingerHover: Plugin = {
  postcssPlugin: 'finger-hover',
  Once(root) {
    const copies = new Map<Rule | AtRule, Rule[]>();
    root.walkRules(/:hover/, (rule) => {
      let after: Rule | AtRule = rule;
      for (let up = rule.parent; up && up.type !== 'root'; up = up.parent) {
        if (up.type === 'atrule' && (up as AtRule).params.includes('hover: hover')) after = up as AtRule;
      }
      const selectors = rule.selectors.filter((s) => s.includes(':hover')).map((s) => s.replaceAll(':hover', '[data-finger]'));
      copies.set(after, [...(copies.get(after) ?? []), rule.clone({ selectors })]);
    });
    for (const [after, rules] of copies) after.after(rules);
  },
};
