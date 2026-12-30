import { calculate, type Calculator } from './lib/calculators';

const box = document.querySelector<HTMLElement>('[data-tool]')!;
const kind = box.dataset.tool as Calculator;
const format = box.querySelector('select');
const formWrap = box.querySelector('div')!;
const output = box.querySelector('output')!;
const addLegBtn = box.querySelector<HTMLButtonElement>('[data-add-leg]');
const resetBtn = box.querySelector<HTMLButtonElement>('[data-reset]') ?? box.querySelector('button')!;

const getInputs = () => Array.from(box.querySelectorAll('input'));

function update() {
  try {
    const rows = calculate(
      kind,
      getInputs().map((input) => input.value),
      format?.value === 'decimal',
    );
    output.replaceChildren(
      ...rows.map(([label, value]) => {
        const row = document.createElement('span');
        const amount = document.createElement('strong');
        amount.textContent = value;
        row.append(label, amount);
        return row;
      }),
    );
  } catch (error) {
    output.textContent = (error as Error).message;
  }
}

function syncDynamicLegButton() {
  if (!addLegBtn) return;
  const legCount = getInputs().length - 1;
  addLegBtn.disabled = legCount >= 10;
}

function example() {
  box.querySelectorAll('[data-dynamic-leg]').forEach((el) => el.remove());
  getInputs().forEach((input) => {
    const decimalDefault = input.dataset.decimal;
    input.value =
      format?.value === 'decimal' && decimalDefault ? decimalDefault : input.defaultValue;
  });
  syncDynamicLegButton();
  update();
}

addLegBtn?.addEventListener('click', () => {
  const legCount = getInputs().length - 1;
  if (legCount >= 10) return;
  const label = document.createElement('label');
  label.dataset.dynamicLeg = '1';
  const nextIdx = legCount + 1;
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'text';
  input.autocomplete = 'off';
  input.maxLength = 20;
  input.defaultValue = '-110';
  input.dataset.decimal = '1.91';
  input.value = format?.value === 'decimal' ? '1.91' : '-110';
  input.addEventListener('input', update);
  label.append(`Selección ${nextIdx}`, input);
  formWrap.insertBefore(label, addLegBtn);
  syncDynamicLegButton();
  update();
});

format?.addEventListener('change', example);
resetBtn.addEventListener('click', example);
getInputs().forEach((input) => input.addEventListener('input', update));
syncDynamicLegButton();
update();
