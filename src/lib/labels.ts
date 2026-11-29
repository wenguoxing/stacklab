import { cpkGrade } from './math';
import type { Distribution } from './types';

/* Human-readable labels shared by the results panel, the examples and the printed report. */

export const GRADE_LABEL = { good: 'Capable', warn: 'Marginal', bad: 'Not capable' } as const;

export const DIST_LABEL: Record<Distribution, string> = {
  normal: 'Normal',
  uniform: 'Uniform',
  triangular: 'Triangular',
};

export function gradeLabel(cpk: number): string {
  return GRADE_LABEL[cpkGrade(cpk)];
}