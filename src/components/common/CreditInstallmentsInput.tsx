import { useId } from 'react';

export function CreditInstallmentsInput({ value, onChange, required = false }: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-gray-700">Parcelas no cartão de crédito</label>
      <input id={id} type="text" inputMode="numeric" pattern="[0-9]*[1-9][0-9]*" required={required}
        value={value} onChange={(event) => onChange(event.target.value)} aria-describedby={id + '-help'}
        className="min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#C5A059]" />
      <p id={id + '-help'} className="mt-1 text-xs text-gray-600">Informe 1 para crédito à vista.</p>
    </div>
  );
}
