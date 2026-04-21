import { useState, useEffect } from "react";

// ─── TEMPO ────────────────────────────────────────────────
function getNow() {
  const n = new Date();
  return `${pad(n.getHours())}:${pad(n.getMinutes())}`;
}
function pad(n) { return String(n).padStart(2, "0"); }
function toMin(t) {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}
function fromMin(m) {
  const t = ((m % 1440) + 1440) % 1440;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

function calcStatus(startTime, flow, volume) {
  if (!startTime || !flow || !volume) return null;
  const duration = volume / flow;
  const durationMin = duration * 60;
  const startMin = toMin(startTime);
  const nowMin = toMin(getNow());
  const elapsed = ((nowMin - startMin) + 1440) % 1440;
  const remaining = durationMin - elapsed;
  const pct = Math.min(Math.max(elapsed / durationMin, 0), 1);
  const endTime = fromMin(startMin + durationMin);
  // próximo frasco: a partir do endTime
  const nextStart = endTime;
  const nextEnd = fromMin(startMin + durationMin * 2);
  return { duration, durationMin, remaining, pct, endTime, nextStart, nextEnd };
}

function calcBottles19(startTime, flow, volume) {
  if (!startTime || !flow || !volume) return null;
  const startMin = toMin(startTime);
  const nowMin = toMin(getNow());
  const elapsed = ((nowMin - startMin) + 1440) % 1440;
  const remainingVolume = Math.max(volume - (flow / 60) * elapsed, 0);
  const target = nowMin <= 19 * 60 ? 19 * 60 : 19 * 60 + 1440;
  const minutes = target - nowMin;
  if (minutes <= 0) return 0;
  const needed = (flow / 60) * minutes;
  return Math.ceil(Math.max(needed - remainingVolume, 0) / volume);
}

function mlInfundido(startTime, flow) {
  if (!startTime || !flow) return null;
  const startMin = toMin(startTime);
  const nowMin = toMin(getNow());
  const elapsed = ((nowMin - startMin) + 1440) % 1440;
  return Math.round((flow / 60) * elapsed);
}

// ─── STATUS: só Ativo/Inativo ─────────────────────────────
function isAtivo(p) {
  return !!(p.startTime && p.flow && p.dietId);
}

// ─── CORES DA BARRA DE PROGRESSO ─────────────────────────
function barColor(pct, remaining) {
  if (remaining <= 0) return "#cbd5e1";
  if (remaining <= 60) return "#ef4444";
  if (pct >= 0.6) return "#f59e0b";
  return "#3b82f6";
}

// ─────────────────────────────────────────────────────────
export default function App() {
  const [diets, setDiets]       = useState([]);
  const [patients, setPatients] = useState([]);
  const [tab, setTab]           = useState("dashboard");
  const [, setTick]             = useState(0);
  const [addingPatient, setAddingPatient] = useState(false);
  const [addingDiet,    setAddingDiet]    = useState(false);
  const [editingId,     setEditingId]     = useState(null);
  const [search,        setSearch]        = useState("");
  const [filterWard,    setFilterWard]    = useState("");
  const [filterBed,     setFilterBed]     = useState("");
  const [sortField,     setSortField]     = useState("status");
  const [sortOrder,     setSortOrder]     = useState("asc");

  const blankP = () => ({ name: "", bed: "", ward: "", dietId: diets[0]?.id ?? null, flow: "", startTime: "", obs: "" });
  const blankD = () => ({ name: "", volume: "" });
  const [pForm, setPForm] = useState(blankP());
  const [dForm, setDForm] = useState(blankD());

  useEffect(() => {
    const storedDiets = localStorage.getItem("nutrimonitor.diets");
    const storedPatients = localStorage.getItem("nutrimonitor.patients");
    if (storedDiets) setDiets(JSON.parse(storedDiets));
    if (storedPatients) setPatients(JSON.parse(storedPatients));
  }, []);

  useEffect(() => {
    localStorage.setItem("nutrimonitor.diets", JSON.stringify(diets));
  }, [diets]);

  useEffect(() => {
    localStorage.setItem("nutrimonitor.patients", JSON.stringify(patients));
  }, [patients]);

  useEffect(() => {
    const iv = setInterval(() => setTick(t => t + 1), 20000);
    return () => clearInterval(iv);
  }, []);

  const getDiet = id => diets.find(d => d.id === id);

  function savePatient() {
    if (!pForm.name.trim() || !pForm.bed.trim()) return;
    setPatients(ps => [...ps, { ...pForm, id: Date.now(), flow: Number(pForm.flow), dietId: pForm.dietId ?? diets[0]?.id }]);
    setAddingPatient(false); setPForm(blankP());
  }
  function saveDiet() {
    const volume = Number(dForm.volume);
    if (!dForm.name.trim() || !volume || volume <= 0) return;
    setDiets(ds => [...ds, { ...dForm, id: Date.now(), volume }]);
    setAddingDiet(false); setDForm(blankD());
  }

  function exportCsv(rows) {
    const quote = value => `"${String(value || "").replace(/"/g, '""')}"`;
    const headers = ["Nome","Leito","Ala","Dieta","Vazão (ml/h)","Início","Término","Restante","Frascos até 19h","Observações"];
    const body = rows.map(p => {
      const d = getDiet(p.dietId);
      const st = calcStatus(p.startTime, p.flow, d?.volume);
      const remaining = st
        ? st.remaining > 0
          ? `${pad(Math.floor(st.remaining / 60))}h ${pad(Math.floor(st.remaining % 60))}m`
          : "Vazio"
        : "—";
      return [
        p.name,
        p.bed,
        p.ward,
        d?.name ?? "—",
        p.flow,
        p.startTime || "—",
        st?.endTime ?? "—",
        remaining,
        calcBottles19(p.startTime, p.flow, d?.volume) ?? "—",
        p.obs || ""
      ].map(quote).join(",");
    });
    const csv = [headers.join(","), ...body].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nutrimonitor-pacientes.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function comparePatients(a, b) {
    const da = getDiet(a.dietId), db = getDiet(b.dietId);
    const sa = !isAtivo(a) || !da ? 3 : (() => { const s = calcStatus(a.startTime, a.flow, da.volume); return s?.remaining <= 60 ? 0 : s?.pct >= 0.6 ? 1 : 2; })();
    const sb = !isAtivo(b) || !db ? 3 : (() => { const s = calcStatus(b.startTime, b.flow, db.volume); return s?.remaining <= 60 ? 0 : s?.pct >= 0.6 ? 1 : 2; })();
    if (sa !== sb) return sa - sb;
    const order = sortOrder === "asc" ? 1 : -1;
    if (sortField === "remaining") {
      const ra = calcStatus(a.startTime, a.flow, da?.volume)?.remaining ?? 9999;
      const rb = calcStatus(b.startTime, b.flow, db?.volume)?.remaining ?? 9999;
      return (ra - rb) * order;
    }
    const getValue = p => {
      if (sortField === "name") return p.name || "";
      if (sortField === "bed") return p.bed || "";
      if (sortField === "ward") return p.ward || "";
      return "";
    };
    return getValue(a).localeCompare(getValue(b)) * order;
  }

  function upd(id, field, val) {
    setPatients(ps => ps.map(p => p.id === id ? { ...p, [field]: val } : p));
  }

  // totais
  const ativos      = patients.filter(p => isAtivo(p) && !!getDiet(p.dietId));
  const inativos    = patients.filter(p => !isAtivo(p) || !getDiet(p.dietId));
  const alertas     = ativos.filter(p => {
    const d = getDiet(p.dietId);
    const s = calcStatus(p.startTime, p.flow, d?.volume);
    return s && s.remaining > 0 && s.remaining <= 60;
  });
  const totalBottles19 = ativos.reduce((acc, p) => {
    const d = getDiet(p.dietId);
    return acc + (calcBottles19(p.startTime, p.flow, d?.volume) ?? 0);
  }, 0);

  const filteredPatients = patients.filter(p =>
    (p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.bed.toLowerCase().includes(search.toLowerCase()) ||
      (p.ward || "").toLowerCase().includes(search.toLowerCase()))
    && (!filterWard || (p.ward || "").toLowerCase().includes(filterWard.toLowerCase()))
    && (!filterBed || p.bed.toLowerCase().includes(filterBed.toLowerCase()))
  );

  const sorted = [...filteredPatients].sort(comparePatients);

  return (
    <div style={{ minHeight:"100vh", background:"#f0f4f8", fontFamily:"'Inter', system-ui, sans-serif", color:"#0f172a" }}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin:0; padding:0; }
        button, input, select, textarea { font-family: inherit; }
        input:focus, select:focus, textarea:focus { outline: 2px solid #3b82f6; outline-offset: -1px; border-color: #3b82f6 !important; }
        .row-hover:hover td { background: #f8faff !important; }
        .btn-row { opacity: 0; transition: opacity .15s; }
        tr:hover .btn-row { opacity: 1; }
        ::-webkit-scrollbar { width:5px; height:5px; }
        ::-webkit-scrollbar-track { background: #f1f5f9; }
        ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius:3px; }
      `}</style>

      {/* ══ SIDEBAR ══ */}
      <div style={{ position:"fixed", left:0, top:0, bottom:0, width:200, background:"#fff", borderRight:"1px solid #e2e8f0", display:"flex", flexDirection:"column", zIndex:50 }}>
        
        {/* Logo */}
        <div style={{ padding:"20px 18px 16px", borderBottom:"1px solid #f1f5f9" }}>
          <div style={{ display:"flex", alignItems:"center", gap:9 }}>
            <div style={{ width:32, height:32, background:"linear-gradient(135deg,#3b82f6,#1d4ed8)", borderRadius:8, display:"flex", alignItems:"center", justifyContent:"center", fontSize:15 }}>💊</div>
            <div>
              <div style={{ fontSize:14, fontWeight:800, color:"#1e3a8a", lineHeight:1 }}>NutriMonitor</div>
              <div style={{ fontSize:10, color:"#94a3b8", letterSpacing:".5px", marginTop:1 }}>Dieta Enteral</div>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav style={{ padding:"10px 8px", flex:1 }}>
          {[
            { key:"dashboard", icon:"⊞", label:"Dashboard" },
            { key:"pacientes", icon:"👤", label:"Pacientes" },
            { key:"dietas",    icon:"🧪", label:"Dietas" },
          ].map(t => (
            <button key={t.key} onClick={() => setTab(t.key)} style={{
              width:"100%", display:"flex", alignItems:"center", gap:9,
              padding:"9px 10px", borderRadius:8, border:"none",
              background: tab===t.key ? "#eff6ff" : "none",
              color: tab===t.key ? "#1d4ed8" : "#64748b",
              fontWeight: tab===t.key ? 600 : 500,
              fontSize:13, cursor:"pointer", transition:"all .15s",
              marginBottom:2,
            }}>
              <span style={{ fontSize:15 }}>{t.icon}</span>{t.label}
            </button>
          ))}
        </nav>

        {/* Alertas rápidos */}
        {alertas.length > 0 && (
          <div style={{ margin:"0 8px 8px", background:"#fef2f2", border:"1px solid #fecaca", borderRadius:8, padding:"10px 12px" }}>
            <div style={{ fontSize:11, fontWeight:700, color:"#dc2626", marginBottom:6 }}>⚠ Trocar em breve</div>
            {alertas.slice(0,4).map(p => (
              <div key={p.id} style={{ fontSize:11, color:"#7f1d1d", padding:"3px 0", borderTop:"1px solid #fecaca" }}>
                <b>{p.name}</b> — Leito {p.bed}
              </div>
            ))}
          </div>
        )}

        {/* Relógio */}
        <div style={{ padding:"12px 16px", borderTop:"1px solid #f1f5f9" }}>
          <div style={{ fontSize:10, color:"#94a3b8", textTransform:"uppercase", letterSpacing:".5px" }}>Agora</div>
          <div style={{ fontSize:22, fontWeight:800, color:"#1e3a8a", letterSpacing:"-0.5px" }}>{getNow()}</div>
        </div>
      </div>

      {/* ══ MAIN ══ */}
      <div style={{ marginLeft:200, padding:"24px 28px", minHeight:"100vh" }}>

        {/* ─── DASHBOARD ─── */}
        {tab === "dashboard" && (
          <>
            <PageHeader title="Dashboard" sub="Visão geral da terapia nutricional" />

            {/* Cards resumo */}
            <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:14, marginBottom:24 }}>
              {[
                { label:"Total de pacientes", value: patients.length, icon:"👥", color:"#1d4ed8", bg:"#eff6ff" },
                { label:"Em dieta (ativos)",  value: ativos.length,   icon:"✅", color:"#059669", bg:"#f0fdf4" },
                { label:"Inativos",           value: inativos.length, icon:"⏸",  color:"#64748b", bg:"#f8fafc" },
                { label:"Frascos até 19h",    value: totalBottles19,  icon:"🫙", color:"#7c3aed", bg:"#faf5ff" },
              ].map(c => (
                <div key={c.label} style={{ background:"#fff", borderRadius:12, border:"1px solid #e2e8f0", padding:"16px 18px", boxShadow:"0 1px 3px rgba(0,0,0,.04)" }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
                    <div>
                      <div style={{ fontSize:11, fontWeight:600, color:"#64748b", textTransform:"uppercase", letterSpacing:".5px", marginBottom:6 }}>{c.label}</div>
                      <div style={{ fontSize:30, fontWeight:800, color:c.color, lineHeight:1 }}>{c.value}</div>
                    </div>
                    <div style={{ width:36, height:36, background:c.bg, borderRadius:9, display:"flex", alignItems:"center", justifyContent:"center", fontSize:17 }}>{c.icon}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Tabela rápida dos ativos */}
            <SectionTitle label={`Pacientes ativos (${ativos.length})`} />
            {ativos.length === 0
              ? <Empty icon="💧" msg="Nenhum paciente ativo" sub="Pacientes com hora de início registrada aparecerão aqui" />
              : <TabelaPacientes rows={ativos} getDiet={getDiet} upd={upd} editingId={editingId} setEditingId={setEditingId} setPatients={setPatients} diets={diets} compact />
            }

            {inativos.length > 0 && (
              <>
                <SectionTitle label={`Inativos (${inativos.length})`} style={{ marginTop:24 }} />
                <TabelaPacientes rows={inativos} getDiet={getDiet} upd={upd} editingId={editingId} setEditingId={setEditingId} setPatients={setPatients} diets={diets} compact />
              </>
            )}
          </>
        )}

        {/* ─── PACIENTES ─── */}
        {tab === "pacientes" && (
          <>
            <PageHeader title="Pacientes" sub="Gerencie todos os pacientes em terapia nutricional enteral">
              <button style={btn("primary")} onClick={() => { setPForm(blankP()); setAddingPatient(true); }}>+ Novo paciente</button>
            </PageHeader>

            {/* barra de busca e filtros */}
            <div style={{ display:"grid", gridTemplateColumns:"1fr auto auto auto", gap:10, marginBottom:16, alignItems:"end" }}>
              <div style={{ position:"relative", minWidth:220 }}>
                <span style={{ position:"absolute", left:10, top:"50%", transform:"translateY(-50%)", color:"#94a3b8", fontSize:13 }}>🔍</span>
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por nome, leito ou ala..."
                  style={{ width:"100%", padding:"8px 10px 8px 30px", fontSize:13, border:"1px solid #e2e8f0", borderRadius:8, background:"#fff" }} />
              </div>

              <input value={filterWard} onChange={e => setFilterWard(e.target.value)} placeholder="Filtrar ala"
                style={{ width:160, padding:"8px 10px", fontSize:13, border:"1px solid #e2e8f0", borderRadius:8, background:"#fff" }} />

              <input value={filterBed} onChange={e => setFilterBed(e.target.value)} placeholder="Filtrar leito"
                style={{ width:140, padding:"8px 10px", fontSize:13, border:"1px solid #e2e8f0", borderRadius:8, background:"#fff" }} />

              <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
                <select value={sortField} onChange={e => setSortField(e.target.value)}
                  style={{ padding:"8px 10px", fontSize:13, border:"1px solid #e2e8f0", borderRadius:8, background:"#fff" }}>
                  <option value="status">Ordenar por status</option>
                  <option value="remaining">Ordenar por tempo restante</option>
                  <option value="name">Ordenar por nome</option>
                  <option value="ward">Ordenar por ala</option>
                  <option value="bed">Ordenar por leito</option>
                </select>
                <button style={btn("ghost")} onClick={() => setSortOrder(o => o === "asc" ? "desc" : "asc")}>
                  {sortOrder === "asc" ? "Asc" : "Desc"}
                </button>
                <button style={btn("primary")} onClick={() => exportCsv(sorted)}>📥 Exportar CSV</button>
              </div>
            </div>

            {sorted.length === 0
              ? <Empty icon="🏥" msg="Nenhum paciente cadastrado" sub="Clique em '+ Novo paciente' para começar" />
              : <TabelaPacientes rows={sorted} getDiet={getDiet} upd={upd} editingId={editingId} setEditingId={setEditingId} setPatients={setPatients} diets={diets} />
            }
          </>
        )}

        {/* ─── DIETAS ─── */}
        {tab === "dietas" && (
          <>
            <PageHeader title="Dietas" sub="Cadastro de fórmulas e volumes de embalagem">
              <button style={btn("primary")} onClick={() => { setDForm(blankD()); setAddingDiet(true); }}>+ Nova dieta</button>
            </PageHeader>

            {diets.length === 0
              ? <Empty icon="🧪" msg="Nenhuma dieta cadastrada" sub="Cadastre as fórmulas antes de adicionar pacientes" />
              : (
                <div style={{ background:"#fff", borderRadius:12, border:"1px solid #e2e8f0", overflow:"hidden", boxShadow:"0 1px 3px rgba(0,0,0,.04)" }}>
                  <table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
                    <THead cols={["Fórmula","Volume","Duração (50ml/h)","Duração (60ml/h)","Duração (80ml/h)","Frascos/24h (50ml/h)",""]} />
                    <tbody>
                      {diets.map((d,i) => (
                        <tr key={d.id} className="row-hover" style={{ borderBottom: i<diets.length-1 ? "1px solid #f1f5f9":"none" }}>
                          <td style={td()}><b style={{ color:"#0f172a" }}>{d.name}</b></td>
                          <td style={td()}><Badge text={`${d.volume} ml`} color="#1d4ed8" bg="#eff6ff"/></td>
                          <td style={td(true)}>{(d.volume/50).toFixed(1)}h</td>
                          <td style={td(true)}>{(d.volume/60).toFixed(1)}h</td>
                          <td style={td(true)}>{(d.volume/80).toFixed(1)}h</td>
                          <td style={td(true)}>{Math.ceil(24*50/d.volume)}</td>
                          <td style={td()}>
                            <button className="btn-row" style={btn("danger-sm")} onClick={() => {
                              setDiets(ds => ds.filter(x=>x.id!==d.id));
                              setPatients(ps => ps.map(p => p.dietId === d.id ? { ...p, dietId: null } : p));
                            }}>Remover</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </>
        )}
      </div>

      {/* ══ MODAL PACIENTE ══ */}
      {addingPatient && (
        <Modal title="Novo paciente" onClose={() => setAddingPatient(false)}>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
            <div style={{ gridColumn:"1/-1" }}>
              <Field label="Nome completo">
                <input style={inp()} value={pForm.name} autoFocus onChange={e=>setPForm(f=>({...f,name:e.target.value}))} placeholder="Nome do paciente"/>
              </Field>
            </div>
            <Field label="Leito / Número">
              <input style={inp()} value={pForm.bed} onChange={e=>setPForm(f=>({...f,bed:e.target.value}))} placeholder="Ex: 101-A"/>
            </Field>
            <Field label="Ala / Setor">
              <input style={inp()} value={pForm.ward} onChange={e=>setPForm(f=>({...f,ward:e.target.value}))} placeholder="Ex: UTI, Clínica"/>
            </Field>
            <Field label="Fórmula / Dieta">
              {diets.length === 0
                ? <p style={{ fontSize:12,color:"#dc2626",padding:8,background:"#fef2f2",borderRadius:6 }}>Cadastre uma dieta primeiro.</p>
                : <select style={inp()} value={pForm.dietId??diets[0].id} onChange={e=>setPForm(f=>({...f,dietId:Number(e.target.value)}))}>
                    {diets.map(d=><option key={d.id} value={d.id}>{d.name} ({d.volume}ml)</option>)}
                  </select>}
            </Field>
            <Field label="Vazão (ml/h)">
              <input style={inp()} type="number" value={pForm.flow} onChange={e=>setPForm(f=>({...f,flow:e.target.value}))} placeholder="Ex: 50"/>
            </Field>
            <div style={{ gridColumn:"1/-1" }}>
              <Field label="Hora de início do frasco atual">
                <div style={{ display:"flex",gap:8 }}>
                  <input style={{...inp(),flex:1}} type="time" value={pForm.startTime} onChange={e=>setPForm(f=>({...f,startTime:e.target.value}))}/>
                  <button style={btn("ghost")} onClick={()=>setPForm(f=>({...f,startTime:getNow()}))}>⏱ Agora</button>
                </div>
              </Field>
            </div>
            <div style={{ gridColumn:"1/-1" }}>
              <Field label="Observações (opcional)">
                <textarea style={{...inp(),resize:"vertical",minHeight:56}} value={pForm.obs} onChange={e=>setPForm(f=>({...f,obs:e.target.value}))} placeholder="Alergias, restrições, notas clínicas..."/>
              </Field>
            </div>
          </div>
          <ModalFooter onCancel={()=>setAddingPatient(false)} onSave={savePatient} />
        </Modal>
      )}

      {/* ══ MODAL DIETA ══ */}
      {addingDiet && (
        <Modal title="Nova fórmula / dieta" onClose={()=>setAddingDiet(false)}>
          <Field label="Nome da fórmula">
            <input style={inp()} value={dForm.name} autoFocus onChange={e=>setDForm(f=>({...f,name:e.target.value}))} placeholder="Ex: Nutrison Energy"/>
          </Field>
          <Field label="Volume do frasco (ml)">
            <input style={inp()} type="number" value={dForm.volume} onChange={e=>setDForm(f=>({...f,volume:e.target.value}))} placeholder="Ex: 500, 1000, 1500"/>
          </Field>
          <ModalFooter onCancel={()=>setAddingDiet(false)} onSave={saveDiet} />
        </Modal>
      )}
    </div>
  );
}

// ── Tabela de pacientes ───────────────────────────────────
function TabelaPacientes({ rows, getDiet, upd, editingId, setEditingId, setPatients, diets, compact }) {
  return (
    <div style={{ background:"#fff", borderRadius:12, border:"1px solid #e2e8f0", overflow:"hidden", boxShadow:"0 1px 3px rgba(0,0,0,.04)" }}>
      <table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
        <THead cols={compact
          ? ["","Paciente","Leito","Dieta","Vazão","Término","Restante","Frascos até 19h",""]
          : ["","Paciente","Leito","Ala","Dieta","Vazão","Início","Término","Restante","Frascos até 19h","Obs",""]
        }/>
        <tbody>
          {rows.map((p, i) => {
            const diet  = getDiet(p.dietId);
            const st    = calcStatus(p.startTime, p.flow, diet?.volume);
            const ativo = isAtivo(p);
            const b19   = calcBottles19(p.startTime, p.flow, diet?.volume);
            const ml    = mlInfundido(p.startTime, p.flow);
            const color = st ? barColor(st.pct, st.remaining) : "#cbd5e1";
            const isE   = editingId === p.id;

            return (
              <tr key={p.id} className="row-hover" style={{ borderBottom: i<rows.length-1?"1px solid #f1f5f9":"none" }}>
                {/* Status + barra */}
                <td style={{ ...td(), width:100, minWidth:100 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                    <span style={{
                      width:8, height:8, borderRadius:"50%", flexShrink:0,
                      background: ativo ? color : "#cbd5e1",
                      boxShadow: ativo && st?.remaining <= 60 ? `0 0 7px ${color}` : "none",
                    }}/>
                    <span style={{ fontSize:11, fontWeight:600, color: ativo ? "#374151" : "#94a3b8" }}>
                      {ativo ? "Ativo" : "Inativo"}
                    </span>
                  </div>
                  {st && ativo && (
                    <div style={{ marginTop:5 }}>
                      <div style={{ height:4, background:"#f1f5f9", borderRadius:2, overflow:"hidden", width:72 }}>
                        <div style={{ height:"100%", width:`${Math.min(st.pct*100,100)}%`, background:color, borderRadius:2, transition:"width .5s" }}/>
                      </div>
                      <div style={{ fontSize:10, color:"#94a3b8", marginTop:2 }}>{Math.round(st.pct*100)}%</div>
                    </div>
                  )}
                </td>

                {/* Nome */}
                <td style={td()}>
                  {isE
                    ? <input style={ilinp(150)} value={p.name} onChange={e=>upd(p.id,"name",e.target.value)}/>
                    : <div>
                        <div style={{ fontWeight:600, color:"#0f172a" }}>{p.name}</div>
                        {p.obs && <div style={{ fontSize:10, color:"#94a3b8", marginTop:1, maxWidth:160, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }} title={p.obs}>📋 {p.obs}</div>}
                      </div>}
                </td>

                {/* Leito */}
                <td style={td()}>
                  {isE
                    ? <input style={ilinp(70)} value={p.bed} onChange={e=>upd(p.id,"bed",e.target.value)}/>
                    : <Badge text={p.bed} color="#1d4ed8" bg="#eff6ff"/>}
                </td>

                {/* Ala (não compact) */}
                {!compact && (
                  <td style={td()}>
                    {isE
                      ? <input style={ilinp(90)} value={p.ward||""} onChange={e=>upd(p.id,"ward",e.target.value)} placeholder="Ala"/>
                      : <span style={{ fontSize:12, color:"#64748b" }}>{p.ward||"—"}</span>}
                  </td>
                )}

                {/* Dieta */}
                <td style={td()}>
                  {isE
                    ? <select style={ilinp(150)} value={p.dietId} onChange={e=>upd(p.id,"dietId",Number(e.target.value))}>
                        {diets.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    : <div>
                        <div style={{ fontWeight:500, color:"#334155" }}>{diet?.name ?? <span style={{color:"#f87171"}}>—</span>}</div>
                        <div style={{ fontSize:11, color:"#94a3b8" }}>{diet?.volume}ml</div>
                      </div>}
                </td>

                {/* Vazão */}
                <td style={td()}>
                  {isE
                    ? <input style={ilinp(65)} type="number" value={p.flow} onChange={e=>upd(p.id,"flow",Number(e.target.value))}/>
                    : <div>
                        <div style={{ fontWeight:600, color:"#0f172a" }}>{p.flow || "—"}<span style={{ fontSize:11, fontWeight:400, color:"#94a3b8" }}> ml/h</span></div>
                        {ml !== null && <div style={{ fontSize:10, color:"#94a3b8" }}>{ml} ml infundidos</div>}
                      </div>}
                </td>

                {/* Início (não compact) */}
                {!compact && (
                  <td style={td()}>
                    {isE
                      ? <div style={{ display:"flex",gap:4 }}>
                          <input style={ilinp(78)} type="time" value={p.startTime||""} onChange={e=>upd(p.id,"startTime",e.target.value)}/>
                          <button style={{ ...btn("ghost"), padding:"3px 6px", fontSize:11 }} onClick={()=>upd(p.id,"startTime",getNow())}>⏱</button>
                        </div>
                      : <span style={{ color:"#475569" }}>{p.startTime||"—"}</span>}
                  </td>
                )}

                {/* Término */}
                <td style={td()}>
                  <span style={{ color: st&&st.remaining<=60&&st.remaining>0 ? "#dc2626" : "#475569", fontWeight: st&&st.remaining<=60&&st.remaining>0 ? 700 : 400 }}>
                    {st?.endTime ?? "—"}
                  </span>
                </td>

                {/* Restante */}
                <td style={td()}>
                  {st
                    ? st.remaining > 0
                      ? <span style={{ color, fontWeight:600 }}>{pad(Math.floor(st.remaining/60))}h {pad(Math.floor(st.remaining%60))}m</span>
                      : <span style={{ color:"#94a3b8" }}>Vazio</span>
                    : <span style={{ color:"#94a3b8" }}>—</span>}
                </td>

                {/* Frascos 19h */}
                <td style={td()}>
                  {b19 !== null
                    ? <div style={{ display:"inline-flex", alignItems:"center", gap:5, background:"#eff6ff", border:"1px solid #bfdbfe", borderRadius:7, padding:"4px 10px" }}>
                        <span style={{ fontSize:16, fontWeight:800, color:"#1d4ed8" }}>{b19}</span>
                        <span style={{ fontSize:10, color:"#3b82f6", fontWeight:600 }}>frascos</span>
                      </div>
                    : <span style={{ color:"#94a3b8" }}>—</span>}
                </td>

                {/* Obs (não compact) */}
                {!compact && (
                  <td style={td()}>
                    {isE
                      ? <input style={ilinp(120)} value={p.obs||""} onChange={e=>upd(p.id,"obs",e.target.value)} placeholder="Observação"/>
                      : <span style={{ fontSize:11, color:"#94a3b8", maxWidth:110, display:"block", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }} title={p.obs}>{p.obs||"—"}</span>}
                  </td>
                )}

                {/* Ações */}
                <td style={{ ...td(), whiteSpace:"nowrap" }}>
                  <button
                    onClick={()=>setEditingId(isE ? null : p.id)}
                    style={{ ...btn(isE?"success-sm":"ghost-sm"), marginRight:4 }}>
                    {isE ? "✓ Salvar" : "Editar"}
                  </button>
                  <button
                    className="btn-row"
                    onClick={()=>setPatients(ps=>ps.filter(x=>x.id!==p.id))}
                    style={btn("danger-sm")}>
                    Remover
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── helpers de UI ─────────────────────────────────────────
function PageHeader({ title, sub, children }) {
  return (
    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end", marginBottom:20 }}>
      <div>
        <h1 style={{ fontSize:20, fontWeight:800, color:"#0f172a", lineHeight:1 }}>{title}</h1>
        {sub && <p style={{ fontSize:12, color:"#64748b", marginTop:4 }}>{sub}</p>}
      </div>
      {children && <div style={{ display:"flex",gap:8 }}>{children}</div>}
    </div>
  );
}
function SectionTitle({ label, style: s }) {
  return <div style={{ fontSize:11, fontWeight:700, color:"#64748b", textTransform:"uppercase", letterSpacing:".8px", marginBottom:10, ...s }}>{label}</div>;
}
function THead({ cols }) {
  return (
    <thead>
      <tr style={{ background:"#f8fafc", borderBottom:"1px solid #e2e8f0" }}>
        {cols.map(c => (
          <th key={c} style={{ padding:"10px 12px", textAlign:"left", fontSize:10, fontWeight:700, color:"#64748b", textTransform:"uppercase", letterSpacing:".5px", whiteSpace:"nowrap" }}>{c}</th>
        ))}
      </tr>
    </thead>
  );
}
function Badge({ text, color, bg }) {
  return <span style={{ background:bg, color, borderRadius:5, padding:"3px 8px", fontSize:12, fontWeight:700, whiteSpace:"nowrap" }}>{text}</span>;
}
function Empty({ icon, msg, sub }) {
  return (
    <div style={{ textAlign:"center", padding:"52px 0", background:"#fff", borderRadius:12, border:"1px solid #e2e8f0" }}>
      <div style={{ fontSize:30, marginBottom:8 }}>{icon}</div>
      <div style={{ fontWeight:600, color:"#374151", marginBottom:4 }}>{msg}</div>
      <div style={{ fontSize:13, color:"#94a3b8" }}>{sub}</div>
    </div>
  );
}
function Modal({ title, onClose, children }) {
  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(15,23,42,.4)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:200,backdropFilter:"blur(3px)" }} onClick={onClose}>
      <div style={{ background:"#fff",borderRadius:14,padding:26,width:"90%",maxWidth:480,boxShadow:"0 20px 60px rgba(0,0,0,.15)",border:"1px solid #e2e8f0",maxHeight:"90vh",overflowY:"auto" }} onClick={e=>e.stopPropagation()}>
        <div style={{ fontWeight:800,fontSize:16,color:"#0f172a",marginBottom:18 }}>{title}</div>
        {children}
      </div>
    </div>
  );
}
function Field({ label, children }) {
  return (
    <div style={{ marginBottom:12 }}>
      <label style={{ display:"block",fontSize:11,fontWeight:700,color:"#64748b",textTransform:"uppercase",letterSpacing:".5px",marginBottom:5 }}>{label}</label>
      {children}
    </div>
  );
}
function ModalFooter({ onCancel, onSave }) {
  return (
    <div style={{ display:"flex",gap:8,justifyContent:"flex-end",marginTop:20,borderTop:"1px solid #f1f5f9",paddingTop:16 }}>
      <button style={btn("ghost")} onClick={onCancel}>Cancelar</button>
      <button style={btn("primary")} onClick={onSave}>Salvar</button>
    </div>
  );
}

function td() { return { padding:"11px 12px", verticalAlign:"middle" }; }
function inp() { return { width:"100%",padding:"8px 10px",fontSize:13,border:"1px solid #d1d5db",borderRadius:7,background:"#fff",color:"#0f172a" }; }
function ilinp(w) { return { width:w,padding:"4px 7px",fontSize:12,border:"1px solid #d1d5db",borderRadius:5,background:"#fff",color:"#0f172a" }; }

function btn(type) {
  const base = { border:"none",borderRadius:7,fontSize:12,fontWeight:600,cursor:"pointer",padding:"7px 14px",transition:"opacity .15s" };
  if (type==="primary")    return { ...base,background:"#1d4ed8",color:"#fff",padding:"9px 18px",fontSize:13 };
  if (type==="ghost")      return { ...base,background:"#fff",color:"#374151",border:"1px solid #e2e8f0" };
  if (type==="ghost-sm")   return { ...base,background:"#fff",color:"#374151",border:"1px solid #e2e8f0",padding:"4px 10px",fontSize:11 };
  if (type==="success-sm") return { ...base,background:"#f0fdf4",color:"#16a34a",border:"1px solid #86efac",padding:"4px 10px",fontSize:11 };
  if (type==="danger-sm")  return { ...base,background:"#fff",color:"#dc2626",border:"1px solid #fecaca",padding:"4px 10px",fontSize:11 };
  return base;
}
