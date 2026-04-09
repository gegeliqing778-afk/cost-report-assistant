export interface CostRecord {
  project_name?: string;
  monthly_output?: number;
  approved_output?: number;
  owner_payable?: number;
  monthly_receipt?: number;
  cumulative_receipt?: number;
  monthly_payment?: number;
  cumulative_payment?: number;
  payment_ratio?: number;
  [key: string]: any;
}

export const CORE_FIELDS = [
  { key: 'project_name',      label: '项目名称',         type: 'text',     required: false },
  { key: 'monthly_output',    label: '本月完成产值',     type: 'number',   required: false, unit: '万元' },
  { key: 'approved_output',   label: '业主批复产值',     type: 'number',   required: false, unit: '万元' },
  { key: 'owner_payable',     label: '业主应付金额',     type: 'number',   required: false, unit: '万元' },
  { key: 'monthly_receipt',   label: '本月收款金额',     type: 'number',   required: false, unit: '万元' },
  { key: 'cumulative_receipt',label: '累计收款金额',     type: 'number',   required: false, unit: '万元' },
  { key: 'monthly_payment',   label: '本月支付下游',     type: 'number',   required: false, unit: '万元' },
  { key: 'cumulative_payment',label: '累计支付下游',     type: 'number',   required: false, unit: '万元' },
  { key: 'payment_ratio',     label: '累计支付下游占比', type: 'computed', required: false, unit: '%' },
];

export interface ValidationResult {
  id: string;
  name: string;
  passed: boolean;
  blocking: boolean;
  errorMsg?: string;
  autoFix?: Partial<CostRecord>;
}

export function validateCostData(data: CostRecord): ValidationResult[] {
  const results: ValidationResult[] = [];

  // R01: 累计支付上限
  if (data.cumulative_payment != null && data.cumulative_receipt != null) {
    const passed = data.cumulative_payment <= data.cumulative_receipt;
    results.push({
      id: 'R01',
      name: '累计支付上限',
      passed,
      blocking: true,
      errorMsg: passed ? undefined : `累计支付下游(${data.cumulative_payment}万)不能超过累计收款金额(${data.cumulative_receipt}万)`,
    });
  }

  // R02: 累计收款合理性
  if (data.cumulative_receipt != null && data.monthly_receipt != null) {
    const passed = data.cumulative_receipt >= data.monthly_receipt;
    results.push({
      id: 'R02',
      name: '累计收款合理性',
      passed,
      blocking: true,
      errorMsg: passed ? undefined : '累计收款金额不能小于本月收款金额',
    });
  }

  // R03: 累计支付合理性
  if (data.cumulative_payment != null && data.monthly_payment != null) {
    const passed = data.cumulative_payment >= data.monthly_payment;
    results.push({
      id: 'R03',
      name: '累计支付合理性',
      passed,
      blocking: true,
      errorMsg: passed ? undefined : '累计支付下游不能小于本月支付下游',
    });
  }

  // R04: 占比自动核算
  if (data.cumulative_payment != null && data.approved_output != null && data.approved_output !== 0) {
    const expected = +(data.cumulative_payment / data.approved_output * 100).toFixed(2);
    const passed = data.payment_ratio != null && Math.abs(data.payment_ratio - expected) < 0.1;
    results.push({
      id: 'R04',
      name: '占比自动核算',
      passed,
      blocking: false,
      errorMsg: passed ? undefined : '支付占比与计算结果不符，系统将自动修正',
      autoFix: passed ? undefined : { payment_ratio: expected },
    });
  }

  // R05: 必填项完整性
  const requiredFields = CORE_FIELDS.filter(f => f.required);
  const missingFields = requiredFields.filter(f => data[f.key] == null || data[f.key] === '');
  const passed = missingFields.length === 0;
  results.push({
    id: 'R05',
    name: '必填项完整性',
    passed,
    blocking: true,
    errorMsg: passed ? undefined : `字段「${missingFields.map(f => f.label).join('、')}」未填写`,
  });

  return results;
}

export function hasBlockingErrors(results: ValidationResult[]): boolean {
  return results.some(r => !r.passed && r.blocking);
}

export function applyAutoFixes(data: CostRecord, results: ValidationResult[]): CostRecord {
  let fixed = { ...data };
  for (const r of results) {
    if (!r.passed && r.autoFix) {
      fixed = { ...fixed, ...r.autoFix };
    }
  }
  return fixed;
}
