import { calculate, type Calculator } from './lib/calculators';

const box = document.querySelector<HTMLElement>('[data-tool]')!;
const kind = box.dataset.tool as Calculator;
const format = box.querySelector('select');
const inputs = Array.from(box.querySelectorAll('input'));
const output = box.querySelector('output')!;

function update() {
  try {
    const rows = calculate(kind, inputs.map(input => input.value), format?.value === 'decimal');
    output.replaceChildren(...rows.map(([label, value]) => {
      const row = document.createElement('span');
      const amount = document.createElement('strong');
      amount.textContent = value;
      row.append(label, amount);
      return row;
    }));
  } catch (error) {
    output.textContent = (error as Error).message;
  }
}

function example() {
  inputs.forEach(input => {
    input.value = format?.value === 'decimal' ? input.dataset.decimal! : input.defaultValue;
  });
  update();
}

format?.addEventListener('change', example);
box.querySelector('button')!.addEventListener('click', example);
inputs.forEach(input => input.addEventListener('input', update));
update();
