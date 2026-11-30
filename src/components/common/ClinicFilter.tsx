import { useApp } from '../../context/AppContext';

export function ClinicFilter() {
  const { units, selectedUnit, setSelectedUnit, isFinance } = useApp();
  return <div className="mb-4">
    <label className="clinic-field">Filtrar por clínica
      <select aria-label="Filtrar por clínica" value={selectedUnit} disabled={isFinance} onChange={e => setSelectedUnit(e.target.value)}>
        {!isFinance && <option value="Todas as Unidades">Todas as clínicas (consolidado)</option>}
        {units.filter(u => u.id !== 'all' && u.ativa !== false && (!isFinance || u.nome === selectedUnit)).map(u =>
          <option key={u.id} value={u.nome}>{u.nome}</option>)}
      </select>
    </label>
  </div>;
}
