export type ParameterFieldSchema = {
    name: string
    label: string
    unit?: string
    type: 'number' | 'boolean' | 'string'
    group: string
    step?: number
}

export const purePursuitParameterSchema: ParameterFieldSchema[] = [
  {
    name: 'velocity_desired',
    label: 'Desired velocity',
    unit: 'm/s',
    type: 'number',
    group: 'Pure Pursuit',
    step: 0.1,
  },
  {
    name: 'lookahead',
    label: 'Lookahead',
    unit: 'm',
    type: 'number',
    group: 'Pure Pursuit',
    step: 0.1,
  },
  {
    name: 'wheelbase',
    label: 'Wheelbase',
    unit: 'm',
    type: 'number',
    group: 'Pure Pursuit',
    step: 0.01,
  },
]

