import { byId } from '../ui'

export type Option = [string, string]
type FieldValue = string | number | boolean
export type Field = {
  key: string
  label: string
  type: 'select' | 'toggle' | 'range' | 'number' | 'text' | 'color'
  options?: Option[]
  min?: number
  max?: number
  units?: string
  placeholder?: string
  maxLength?: number
  secondary?: boolean
}

export const choose = (
  key: string,
  label: string,
  options: Option[],
): Field => ({ key, label, type: 'select', options })
export const slider = (
  key: string,
  label: string,
  min: number,
  max: number,
  units = '%',
): Field => ({ key, label, type: 'range', min, max, units })
export const toggle = (key: string, label: string): Field => ({
  key,
  label,
  type: 'toggle',
})

export function fields(
  hostId: string,
  definitions: Field[],
  set: (
    key: string,
    value: FieldValue,
    commit: boolean,
    control: HTMLInputElement | HTMLSelectElement,
  ) => void,
) {
  const host = byId(hostId)
  const controls = new Map<
    string,
    {
      input: HTMLInputElement | HTMLSelectElement
      row: HTMLLabelElement
      update: (value: unknown) => void
    }
  >()
  for (const field of definitions) {
    const row = document.createElement('label')
    row.className = 'field'
    row.dataset.kind = field.type
    row.classList.toggle('field-secondary', field.secondary === true)
    const title = document.createElement('span')
    title.className = 'field-title'
    title.textContent = field.label
    const control = document.createElement('span')
    control.className = 'field-control'
    const input = document.createElement(
      field.type === 'select' ? 'select' : 'input',
    )
    if (input instanceof HTMLSelectElement) {
      for (const [value, name] of field.options ?? [])
        input.add(new Option(name, value))
    } else {
      input.type = field.type === 'toggle' ? 'checkbox' : field.type
      if (field.type === 'toggle') input.setAttribute('role', 'switch')
      if (field.type === 'range' || field.type === 'number') {
        input.min = String(field.min)
        input.max = String(field.max)
        input.step = '1'
      }
      if (field.maxLength) input.maxLength = field.maxLength
      if (field.placeholder) input.placeholder = field.placeholder
    }
    control.append(input)
    const output =
      field.type === 'range' || field.type === 'color'
        ? document.createElement('span')
        : undefined
    if (output) {
      output.className = 'field-value'
      output.setAttribute('aria-hidden', 'true')
      control.append(output)
    }
    row.append(title, control)
    host.append(row)

    const updateDisplay = () => {
      if (!output) return
      if (field.type === 'range') {
        const percentage =
          (100 * (Number(input.value) - field.min!)) / (field.max! - field.min!)
        input.style.setProperty('--range-progress', percentage + '%')
        const value = input.value + (field.units ?? '')
        output.textContent = value
        input.setAttribute('aria-valuetext', value)
      } else output.textContent = input.value.toUpperCase()
    }
    const change = (commit: boolean) => {
      const val =
        field.type === 'toggle'
          ? (input as HTMLInputElement).checked
          : field.type === 'range' || field.type === 'number'
            ? (input as HTMLInputElement).valueAsNumber
            : input.value
      updateDisplay()
      set(field.key, val, commit, input)
    }
    input.addEventListener('change', () => change(true))
    if (field.type === 'color' || field.type === 'range')
      input.addEventListener('input', () => change(false))
    controls.set(field.key, {
      input,
      row,
      update(value) {
        if (value === undefined) return
        if (field.type === 'toggle')
          (input as HTMLInputElement).checked = Boolean(value)
        else input.value = String(value)
        updateDisplay()
      },
    })
  }
  return {
    update(data: object) {
      for (const [key, control] of controls)
        control.update((data as Record<string, unknown>)[key])
    },
    control(key: string) {
      return controls.get(key)!.input
    },
    disabled(key: string, disabled: boolean) {
      const { input, row } = controls.get(key)!
      input.disabled = disabled
      row.setAttribute('aria-disabled', String(disabled))
    },
  }
}
