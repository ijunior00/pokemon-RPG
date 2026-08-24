/* ============================================
   POKEMON 5E RPG - PLAYER JS (UPDATED)
   ============================================ */

let currentEncounter = null;
let playerTeam = TRAINER_DATA.team || [];
let battleActive = false;

// Nature modifiers: +10% boosted stat, -10% lowered stat
const NATURE_MODIFIERS = {
    Adamant:{ATK:1.1,SPA:0.9}, Modest:{SPA:1.1,ATK:0.9}, Jolly:{SPE:1.1,SPA:0.9},
    Timid:{SPE:1.1,ATK:0.9},  Bold:{DEF:1.1,ATK:0.9},   Impish:{DEF:1.1,SPA:0.9},
    Calm:{SPD:1.1,ATK:0.9},   Careful:{SPD:1.1,SPA:0.9}, Brave:{ATK:1.1,SPE:0.9},
    Quiet:{SPA:1.1,SPE:0.9},  Relaxed:{DEF:1.1,SPE:0.9}, Sassy:{SPD:1.1,SPE:0.9},
    Lonely:{ATK:1.1,DEF:0.9}, Naughty:{ATK:1.1,SPD:0.9}, Mild:{SPA:1.1,DEF:0.9},
    Rash:{SPA:1.1,SPD:0.9},   Lax:{DEF:1.1,SPD:0.9},     Gentle:{SPD:1.1,DEF:0.9},
    Hasty:{SPE:1.1,DEF:0.9},  Naive:{SPE:1.1,SPD:0.9}
};

function applyNatureToStats(stats, nature) {
    if (!nature || !NATURE_MODIFIERS[nature]) return stats;
    const result = {...stats};
    for (const [stat, mult] of Object.entries(NATURE_MODIFIERS[nature])) {
        if (result[stat] != null) result[stat] = Math.round(result[stat] * mult);
    }
    return result;
}

// ============================================
// SOCKET EVENTS
// ============================================
socket.on('xp_update', (data) => {
    const bar = document.getElementById('player-xp-bar');
    const text = document.getElementById('player-xp-text');
    const percentage = (data.xp / data.xp_to_next) * 100;
    bar.style.width = `${percentage}%`;
    text.textContent = `${data.xp} / ${data.xp_to_next} XP`;
    if (data.leveled_up) {
        const badge = document.getElementById('trainer-level-badge');
        if (badge) {
            badge.textContent = `Nível ${data.level}`;
            badge.classList.add('level-up-animation');
            setTimeout(() => badge.classList.remove('level-up-animation'), 1000);
        }
        alert(`🎉 Parabéns! Você subiu para o Nível ${data.level}!`);
    }
    // A animação de evolução chega pelo evento 'evolution_focus' (broadcast
    // para a mesa inteira); aqui só recarrega o time se houve evolução.
    if (data.evolutions && data.evolutions.length > 0) {
        fetch('/player/team-data').then(r => r.json()).then(team => {
            if (team && !team.error) {
                playerTeam = team;
                TRAINER_DATA.team = team;
                if (typeof renderTeam === 'function') renderTeam();
            }
        }).catch(() => {});
    }
});

function renderPlayerQuestCard(quest) {
    const catIcon = quest.category === 'urgent' ? '🔥' : quest.category === 'side' ? '📌' : '⭐';
    const objDone = (quest.objectives || []).filter(o => o.done).length;
    const objTotal = (quest.objectives || []).length;
    const pct = objTotal ? Math.round(objDone / objTotal * 100) : 0;
    const objHtml = objTotal ? `
        <div style="margin:0.5rem 0;">
            <div style="display:flex;justify-content:space-between;font-size:0.8rem;color:var(--muted);margin-bottom:2px;">
                <span>Progresso</span><span>${objDone}/${objTotal}</span>
            </div>
            <div style="height:6px;background:var(--border);border-radius:4px;">
                <div id="progress-bar-${quest.id}" style="width:${pct}%;height:100%;background:var(--success);border-radius:4px;transition:width 0.3s;"></div>
            </div>
            <div style="margin-top:0.4rem;">
                ${(quest.objectives || []).map((o, i) => `
                    <label id="obj-label-${quest.id}-${i}" style="display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;cursor:pointer;margin-bottom:0.2rem;${o.done ? 'opacity:0.5;text-decoration:line-through;' : ''}">
                        <input type="checkbox" ${o.done ? 'checked' : ''} onchange="playerToggleObjective('${quest.id}', ${i}, this)">
                        ${o.text}
                    </label>`).join('')}
            </div>
        </div>` : '';
    return `<div class="quest-card" id="player-quest-${quest.id}" data-quest-id="${quest.id}">
        <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.3rem;">
            <span class="quest-category-badge cat-${quest.category||'main'}">${catIcon}</span>
            <h4 style="margin:0;flex:1;">${quest.title}</h4>
            <span class="quest-city">📍 ${quest.city||''}</span>
            ${quest.xp_reward ? `<span class="quest-xp">🌟 ${quest.xp_reward} XP</span>` : ''}
        </div>
        <p style="margin:0.2rem 0;color:var(--text-muted);font-size:0.9rem;">${quest.description||''}</p>
        ${objHtml}
        <textarea id="notes-${quest.id}" placeholder="Suas anotações..." rows="2"
                  style="width:100%;resize:vertical;font-size:0.85rem;margin-top:0.4rem;"
                  onblur="saveQuestNotes('${quest.id}')">${quest._my_note || ''}</textarea>
    </div>`;
}

socket.on('new_quest', (quest) => {
    const list = document.getElementById('player-quests');
    const emptyState = document.getElementById('no-quests-msg');
    if (emptyState) emptyState.remove();
    list.insertAdjacentHTML('afterbegin', renderPlayerQuestCard(quest));
    playNotificationSound();
    showNotification(`📜 Nova quest: ${quest.title}`, 'info');
});

socket.on('quest_updated', (quest) => {
    const card = document.getElementById(`player-quest-${quest.id}`);
    if (card) {
        const note = document.getElementById(`notes-${quest.id}`)?.value || '';
        quest._my_note = note;
        card.outerHTML = renderPlayerQuestCard(quest);
    }
});

socket.on('quest_deleted', (data) => {
    const card = document.getElementById(`player-quest-${data.quest_id}`);
    if (card) card.remove();
});

socket.on('quest_completed', (data) => {
    const card = document.getElementById(`player-quest-${data.quest_id}`);
    if (card) {
        card.classList.add('quest-completed');
        card.style.opacity = '0.6';
        card.querySelectorAll('button, input').forEach(el => el.disabled = true);
    }
    if (data.xp_reward > 0) showNotification(`✅ Quest completada! +${data.xp_reward} XP!`, 'success');
});

async function playerToggleObjective(questId, idx, checkbox) {
    const res = await fetch(`/quests/${questId}/objectives/${idx}/toggle`, { method: 'POST' });
    const data = await res.json();
    if (!data.quest) { checkbox.checked = !checkbox.checked; return; }
    // Update progress bar
    const objs = data.quest.objectives || [];
    const done = objs.filter(o => o.done).length;
    const total = objs.length;
    const bar = document.getElementById(`progress-bar-${questId}`);
    if (bar) bar.style.width = `${total ? Math.round(done/total*100) : 0}%`;
    // Update label style
    const lbl = document.getElementById(`obj-label-${questId}-${idx}`);
    if (lbl) {
        if (checkbox.checked) {
            lbl.style.opacity = '0.5'; lbl.style.textDecoration = 'line-through';
        } else {
            lbl.style.opacity = ''; lbl.style.textDecoration = '';
        }
    }
    if (data.auto_completed) showNotification('🎉 Todos os objetivos completos! A quest foi finalizada!', 'success');
}

async function saveQuestNotes(questId) {
    const note = document.getElementById(`notes-${questId}`)?.value || '';
    await fetch(`/quests/${questId}/notes`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ note })
    });
}

function togglePlayerCompleted() {
    const el = document.getElementById('player-completed-quests');
    const icon = document.getElementById('completed-toggle-icon');
    if (!el) return;
    const visible = el.style.display !== 'none';
    el.style.display = visible ? 'none' : '';
    if (icon) icon.textContent = visible ? '▼' : '▲';
}

socket.on('master_action', (data) => {
    if (data.type === 'forced_encounter') {
        const flags = [data.is_shiny ? '✨ SHINY' : '', data.is_mega ? '🔮 MEGA' : '',
                       data.ambush ? '💀 EMBOSCADA' : ''].filter(Boolean).join(' + ');
        currentEncounter = {
            pokemon:  data.pokemon,
            level:    data.level,
            is_shiny: data.is_shiny || false,
            is_mega:  data.is_mega  || false,
            ambush:   data.ambush   || false,
            route_id: data.route_id || null,
            hunt_mode: data.hunt_mode || 'normal',
            // 🎭 stats de história do mestre (% por stat — números ocultos)
            stat_mods: data.stat_mods || null,
            wild_moves: (data.wild_moves && data.wild_moves.length)
                        ? data.wild_moves
                        : (data.pokemon?.startingMoves?.slice(-4) || [])
        };
        // limpa o aviso "aguarde o mestre" — a caçada foi liberada
        const failBox = document.getElementById('hunt-fail-msg');
        if (failBox) failBox.classList.add('hidden');
        displayEncounter(currentEncounter);
        document.getElementById('encounter-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const verb = data.random_hunt ? 'liberou uma Caçada Aleatória' : 'enviou um Pokémon Selvagem';
        alert(`⚔️ O Mestre ${verb}!${flags ? ' ' + flags : ''}`);
    }
});

// Encontro negado pelo servidor (sem liberação do mestre)
socket.on('encounter_denied', (d) => {
    if (typeof showNotification === 'function') showNotification(d.message || 'Aguarde o Mestre liberar um encontro.', 'error');
    else alert(d.message || 'Aguarde o Mestre liberar um encontro.');
});

// Custom EVs: o mestre concedeu/removeu pontos (Potencial ou Treinamento)
socket.on('pokemon_points_update', (d) => {
    const poke = (typeof playerTeam !== 'undefined' && playerTeam[d.pokemon_idx]) || null;
    if (poke) {
        const field = d.kind === 'training' ? 'training_bonus' : 'potential_special';
        poke[field] = Math.max(0, (poke[field] || 0) + (d.amount || 0));
        poke.statPointsAvailable = d.statPointsAvailable;
        if (window._editingPokeSlot === d.pokemon_idx) renderPokeStatPoints(poke);
    }
    const kindLabel = d.kind === 'training' ? 'Treinamento' : 'Potencial';
    const verb = (d.amount || 0) >= 0 ? 'concedeu' : 'removeu';
    const msg = `⚡ Mestre ${verb} ${Math.abs(d.amount || 0)} ponto(s) de ${kindLabel} a ${d.pokemon_name}.`;
    if (typeof showNotification === 'function') showNotification(msg, 'success');
});

// ============================================
// BATALHA EM DUPLA (caçada em grupo) — 2v1 / 2v2
// Painel compartilhado, servidor autoritativo. Ataca só no seu turno.
// ============================================
let _groupBattleView = null;

function _ensureGroupOverlay() {
    let ov = document.getElementById('group-battle-overlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'group-battle-overlay';
    ov.style.cssText = 'position:fixed;inset:0;z-index:9998;display:none;flex-direction:column;align-items:center;justify-content:flex-start;padding:2vh 1rem;overflow-y:auto;background:rgba(6,10,20,0.94);';
    ov.innerHTML = `<div id="group-battle-card" style="max-width:760px;width:100%;background:var(--card-bg,#151b2b);border:2px solid var(--accent,#ffcb05);border-radius:16px;padding:1rem 1.2rem;box-shadow:0 12px 40px rgba(0,0,0,0.6);"></div>`;
    document.body.appendChild(ov);
    return ov;
}

function _gbHpBar(c) {
    const pct = c.maxHp ? Math.max(0, Math.round(100 * c.hp / c.maxHp)) : 0;
    const col = c.fainted ? '#555' : c.side === 'ally' ? '#4caf50' : '#e53935';
    return `<div style="background:rgba(255,255,255,0.12);border-radius:6px;height:12px;overflow:hidden;margin-top:2px;">
        <div id="gb-hp-${c.cid}" style="width:${pct}%;height:100%;background:${col};transition:width 0.3s;"></div></div>`;
}

function _gbCombatantHtml(c, isTurn) {
    const spr = c.number ? getPokemonSpriteUrl(c.number, c.is_shiny) : '';
    const ring = isTurn ? 'box-shadow:0 0 0 3px var(--accent,#ffcb05);' : '';
    const dead = c.fainted ? 'opacity:0.4;filter:grayscale(1);' : '';
    return `<div id="gb-card-${c.cid}" style="flex:1;min-width:130px;background:rgba(255,255,255,0.05);border-radius:10px;padding:0.5rem;${ring}${dead}">
        <div style="display:flex;align-items:center;gap:0.4rem;">
            ${spr ? `<img id="gb-spr-${c.cid}" src="${spr}" width="42" height="42" alt="" style="object-fit:contain;"${c.is_shiny ? ' class="sprite-shiny"' : ''}>` : ''}
            <div style="flex:1;">
                <div style="font-weight:700;font-size:0.85rem;">${isTurn ? '▶️ ' : ''}${c.name}${c.fainted ? ' 💀' : ''}</div>
                ${c.side === 'wild' && c.trainer_name ? `<div style="font-size:0.68rem;color:#ab47bc;font-weight:700;">🎭 ${escapeHtml(c.trainer_name)}${c.bench > 0 ? ` (+${c.bench} no time)` : ''}</div>` : ''}
                <div style="font-size:0.72rem;opacity:0.8;">Nv.${c.level || '?'} · ${c.hp}/${c.maxHp} HP</div>
            </div>
        </div>${_gbHpBar(c)}<div>${renderStageBadges(c.stat_stages)}</div></div>`;
}

// FX da batalha em grupo: compara o estado anterior com o novo e anima o que
// mudou (dano, cura, desmaio, entrada de Pokémon) no DOM RECÉM-renderizado.
function _gbApplyFx(prev, view) {
    if (!prev || !window.FX || prev.id !== view.id) return;
    const prevBy = {};
    for (const c of (prev.combatants || [])) prevBy[c.cid] = c;
    for (const c of (view.combatants || [])) {
        const p = prevBy[c.cid];
        if (!p) continue;
        const card = document.getElementById(`gb-card-${c.cid}`);
        const spr = document.getElementById(`gb-spr-${c.cid}`) || card;
        const fill = document.getElementById(`gb-hp-${c.cid}`);
        // troca/reposição/reforço do vilão: mesmo slot, Pokémon diferente
        if (p.name !== c.name && !c.fainted) {
            if (FX.sendOut) FX.sendOut(spr);
            continue;
        }
        if (c.hp < p.hp) {
            const dmg = p.hp - c.hp;
            if (FX.hitShake) FX.hitShake(card, dmg >= (c.maxHp || 99) * 0.25);
            if (FX.hpHit && fill && c.maxHp) {
                FX.hpHit(fill, Math.max(0, p.hp / c.maxHp * 100),
                               Math.max(0, c.hp / c.maxHp * 100));
            }
            if (FX.damagePop) FX.damagePop(spr, `-${dmg}`, 'dmg');
            if (c.fainted && !p.fainted) {
                if (FX.faintDrop) FX.faintDrop(spr);
                playSound('faint');
            } else playSound('hit');
        } else if (c.hp > p.hp && FX.damagePop) {
            FX.damagePop(spr, `+${c.hp - p.hp}`, 'heal');
        }
    }
    // callouts (crítico/super efetivo/reforço...) das entradas novas do log
    const _all = view.log || [];
    const newLog = _all.slice(_all.length - _gbNewLogCount(prev, view));
    const host = document.getElementById('group-battle-card');
    for (const l of newLog) _maybeCallout(l.message || '', host);
}

// Quantas entradas do log são novas (o servidor manda só as últimas 25 —
// compara pelo conteúdo do fim do log anterior dentro do novo).
function _gbNewLogCount(prev, view) {
    const a = prev.log || [], b = view.log || [];
    if (!a.length) return b.length;
    const lastMsg = JSON.stringify(a[a.length - 1]);
    for (let i = b.length - 1; i >= 0; i--) {
        if (JSON.stringify(b[i]) === lastMsg) return b.length - 1 - i;
    }
    return b.length;
}

function renderGroupBattle(view) {
    const _prevView = _groupBattleView;
    _groupBattleView = view;
    const ov = _ensureGroupOverlay();
    const card = ov.querySelector('#group-battle-card');
    ov.style.display = 'flex';

    const myId = String(window.CURRENT_USER_ID);
    const allies = view.combatants.filter(c => c.side === 'ally');
    const wilds  = view.combatants.filter(c => c.side === 'wild');
    const turnC  = view.combatants.find(c => c.cid === view.turn_cid);
    const myTurn = view.phase === 'active' && turnC && turnC.side === 'ally'
                   && String(turnC.player_id) === myId;
    const myC = allies.find(c => String(c.player_id) === myId && !c.fled);
    const myBenchHtml = _gbBenchOptions(myC);
    const myDown = view.phase === 'active' && myC && myC.fainted && !myC.captured;

    const alliesHtml = allies.map(c => _gbCombatantHtml(c, c.cid === view.turn_cid)).join('');
    const wildsHtml  = wilds.map(c => _gbCombatantHtml(c, c.cid === view.turn_cid)).join('');
    const log = (view.log || []).slice(-7).map(l => `<div>• ${l.message || ''}</div>`).join('');

    let controls = '';
    if (view.phase === 'finished') {
        const win = view.winner === 'ally';
        const endMsg = win ? (view.villain ? '🎉 Os vilões foram derrotados!'
                : view.ambush ? '🎉 Você sobreviveu à emboscada!' : '🎉 Vitória da dupla!')
            : view.winner === 'fled' ? '🏃 A dupla fugiu da batalha.'
            : view.winner === 'master_ended' ? '⏹ O Mestre encerrou a batalha.'
            : (view.villain ? '💀 Os vilões venceram a batalha!'
                : view.ambush ? '💀 A emboscada te venceu!' : '💀 A dupla foi derrotada!');
        const endCol = win ? '#66bb6a' : (view.winner === 'fled' || view.winner === 'master_ended') ? '#ffcb05' : '#e53935';
        controls = `<div style="text-align:center;font-size:1.3rem;font-weight:800;margin:0.6rem 0;color:${endCol};">
            ${endMsg}</div>
            <button class="btn btn-primary" style="width:100%;" onclick="closeGroupBattle()">Fechar</button>`;
    } else if (myTurn) {
        const aliveWilds = wilds.filter(w => !w.fainted);
        const moveOpts = (turnC.moves || ['Tackle']).map(m => `<option value="${m}">${m}</option>`).join('');
        const targetOpts = aliveWilds.map(w => `<option value="${w.cid}">${w.name} (${w.hp}/${w.maxHp})</option>`).join('');
        controls = `<div style="margin-top:0.6rem;padding:0.6rem;border:1px solid var(--accent,#ffcb05);border-radius:10px;">
            <div style="font-weight:700;margin-bottom:0.4rem;">🎯 Seu turno — ${turnC.name}!</div>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:flex-end;">
                <div class="form-group" style="flex:1;min-width:130px;"><label>Golpe</label>
                    <select id="gb-move">${moveOpts}</select></div>
                <div class="form-group" style="flex:1;min-width:130px;"><label>Alvo</label>
                    <select id="gb-target">${targetOpts}</select></div>
                <button class="btn btn-danger" onclick="groupBattleAttack()">⚔️ Atacar</button>
                ${view.ambush ? '' : '<button class="btn btn-secondary" onclick="groupBattleFlee()">🏃 Fugir</button>'}
            </div>
            ${view.villain ? '' : `
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:flex-end;margin-top:0.5rem;border-top:1px dashed rgba(255,255,255,0.2);padding-top:0.5rem;">
                <div class="form-group" style="flex:1;min-width:150px;"><label>Pokébola</label>
                    <select id="gb-ball">${pokeballOptionsHtml()}</select></div>
                <button class="btn btn-primary" onclick="groupBattleCapture()">🎯 Capturar</button>
            </div>
            <div style="font-size:0.72rem;opacity:0.7;margin-top:0.2rem;">A bola vai no alvo selecionado acima. Regra: ≤40% do HP (65% se dormindo/congelado). O arremesso consome o seu turno; se quebrar, o selvagem continua na luta.</div>`}
            ${myBenchHtml ? `
            <div style="margin-top:0.5rem;border-top:1px dashed rgba(255,255,255,0.2);padding-top:0.5rem;">
                <label style="font-size:0.8rem;">🔄 Trocar por (toque no card):</label>
                ${myBenchHtml}
            </div>
            <div style="font-size:0.72rem;opacity:0.7;margin-top:0.2rem;">A troca consome o seu turno. Quem sai guarda o HP da luta.</div>` : ''}
            </div>`;
    } else if (myDown && myBenchHtml) {
        // 💀 Meu Pokémon caiu, mas tenho banco: REPOSIÇÃO fora do turno
        controls = `<div style="margin-top:0.6rem;padding:0.6rem;border:2px solid #e53935;border-radius:10px;">
            <div style="font-weight:800;margin-bottom:0.4rem;color:#e53935;">💀 ${myC.name} desmaiou — toque no próximo Pokémon para enviar!</div>
            ${myBenchHtml}</div>`;
    } else if (view.phase === 'active') {
        const who = turnC ? turnC.name : '...';
        const wildWaiting = turnC && turnC.side === 'wild' && view.wild_auto === false;
        controls = wildWaiting
            ? `<div style="text-align:center;opacity:0.85;margin-top:0.6rem;">⏳ Vez de <strong>${who}</strong> — aguardando o <strong>Mestre</strong> jogar o selvagem (modo manual).</div>`
            : `<div style="text-align:center;opacity:0.85;margin-top:0.6rem;">⏳ Vez de <strong>${who}</strong> — aguarde.</div>`;
    }

    const gbTitle = view.villain ? `🎭 Batalha de Vilão — ${view.mode}`
        : view.ambush ? `💀 EMBOSCADA — ${view.mode}`
        : `👥 Batalha em Dupla — ${view.mode}`;
    card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;">
            <strong${view.ambush ? ' style="color:#e53935;"' : ''}>${gbTitle}</strong>
            <span style="opacity:0.75;font-size:0.85rem;">Rodada ${view.round}</span>
        </div>
        ${view.ambush ? '<div style="font-size:0.78rem;color:#e53935;font-weight:700;margin-bottom:0.3rem;">Você foi cercado por dois selvagens — não dá para fugir!</div>' : ''}
        <div style="font-size:0.75rem;opacity:0.7;margin-bottom:0.2rem;">${view.ambush ? '🟢 Seu Pokémon' : '🟢 Sua dupla'}</div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">${alliesHtml}</div>
        <div style="text-align:center;font-weight:800;margin:0.4rem 0;opacity:0.8;">⚔️ VS ⚔️</div>
        <div style="font-size:0.75rem;opacity:0.7;margin-bottom:0.2rem;">${view.villain ? '🔴 Pokémon dos vilões' : '🔴 Selvagens'}</div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">${wildsHtml}</div>
        ${controls}
        <div style="margin-top:0.6rem;font-size:0.8rem;opacity:0.85;max-height:120px;overflow-y:auto;background:rgba(0,0,0,0.25);border-radius:8px;padding:0.4rem 0.6rem;">${log}</div>`;

    // FX: anima o DOM novo comparando com o estado anterior (dano, desmaio,
    // entrada de Pokémon, callouts) — depois do innerHTML, nunca antes
    try { _gbApplyFx(_prevView, view); } catch (e) {}
}

function groupBattleAttack() {
    if (!_groupBattleView) return;
    const move = document.getElementById('gb-move')?.value;
    const target = document.getElementById('gb-target')?.value;
    if (!target) { showNotification('Escolha um alvo', 'error'); return; }
    socket.emit('group_battle_action', {
        battle_id: _groupBattleView.id, move_name: move, target_cid: target
    });
}

// Opções de troca: Pokémon VIVOS do time fora de campo (o servidor valida) —
// carrossel com sprites; devolve '' se não há ninguém para entrar
function _gbBenchOptions(myC) {
    if (!myC) return '';
    const cards = (playerTeam || [])
        .map((p, i) => ({ p, i }))
        .filter(({ p }) => (p.currentHp === undefined || p.currentHp > 0)
            && pokeObeys(p)   // ☠️ acima do teto de obediência não entra
            && !((p.nickname || p.name) === myC.name && p.level === myC.level))
        .map(({ p, i }) => ({
            number: p.number, is_shiny: p.is_shiny,
            name: p.nickname || p.name, level: p.level,
            hp: p.currentHp ?? p.maxHp ?? 20, maxHp: p.maxHp || 20,
            cls: '', tag: '', onclick: `groupBattleSwitchTo(${i})`,
        }));
    return cards.length ? pokeCarouselHtml(cards) : '';
}

function groupBattleSwitchTo(idx) {
    if (!_groupBattleView) return;
    socket.emit('group_battle_action', {
        battle_id: _groupBattleView.id, action: 'switch', new_index: idx
    });
}

function groupBattleFlee() {
    if (!_groupBattleView) return;
    if (!confirm('🏃 Fugir da batalha? Seu Pokémon sai da luta (sem XP). Se o parceiro continuar, a batalha segue sem você.')) return;
    socket.emit('group_battle_action', {
        battle_id: _groupBattleView.id, action: 'flee'
    });
}

// 🎯 Captura na batalha em dupla: POST /player/capture com battle_id +
// target_cid — resolução 100% no servidor (bola, teto de HP, d20, turno).
async function groupBattleCapture() {
    if (!_groupBattleView) return;
    const ball = document.getElementById('gb-ball')?.value || 'pokeball';
    const target = document.getElementById('gb-target')?.value;
    try {
        const r = await fetch('/player/capture', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ battle_id: _groupBattleView.id, target_cid: target, ball_type: ball })
        });
        const d = await r.json();
        if (!r.ok || d.error) {
            showNotification(d.error || 'Falha na captura', 'error');
            return;
        }
        window.bagItems = d.bag || window.bagItems;
        const caught = d.result === 'caught';
        showNotification((d.log || []).join(' · '), caught ? 'success' : 'info');
        if (caught) {
            try { FX.callout && FX.callout('CAPTURADO!', 'success'); } catch (e) {}
            playSound('levelup');
            // atualiza a lista do time local (o servidor já salvou)
            if (d.captured && d.destination === 'team') {
                playerTeam.push(d.captured);
                TRAINER_DATA.team = playerTeam;
                try { refreshTeamDisplay(); } catch (e) {}
            }
        }
        // o estado da batalha chega pelo broadcast group_battle_update/end
    } catch (e) {
        showNotification('Erro de rede na captura', 'error');
    }
}

// ============================================================
// MODO ESPECTADOR — todas as batalhas da mesa, ao vivo
// (snapshots compactos via 'spectate_update'; batalhas em que EU
//  participo são filtradas — já tenho a UI completa delas)
// ============================================================
window._spectate = {};
let _spectateOpen = false;

socket.on('spectate_update', (d) => {
    if (!d || !d.id) return;
    const myId = String(window.CURRENT_USER_ID || '');
    if ((d.players || []).map(String).includes(myId)) return;
    if (d.finished) {
        // mostra o resultado por alguns segundos antes de sumir
        if (window._spectate[d.id]) {
            window._spectate[d.id] = Object.assign(window._spectate[d.id], d);
            setTimeout(() => { delete window._spectate[d.id]; renderSpectatePanel(); }, 6000);
        }
    } else {
        window._spectate[d.id] = d;
    }
    renderSpectatePanel();
});

function _spectateHpBar(hp, max, color) {
    const pct = max ? Math.max(0, Math.min(100, Math.round(100 * hp / max))) : 0;
    return `<div style="background:rgba(255,255,255,0.12);border-radius:4px;height:8px;overflow:hidden;margin:2px 0;">
        <div style="width:${pct}%;height:100%;background:${color};transition:width 0.3s;"></div></div>`;
}

function _spectateEntryHtml(d) {
    let title = '', body = '';
    if (d.kind === 'wild') {
        const a = d.ally || {}, w = d.wild || {};
        title = `🌿 ${d.trainer || 'Treinador'} vs ${w.name || 'Selvagem'}${w.is_shiny ? ' ✨' : ''}`;
        body = `
            <div style="font-size:0.78rem;">🟢 ${a.name || '?'} Nv.${a.level || '?'} — ${a.hp}/${a.max_hp} HP${_spectateHpBar(a.hp, a.max_hp, '#4caf50')}</div>
            <div style="font-size:0.78rem;">🔴 ${w.name || '?'} Nv.${w.level || '?'} — ${w.hp}/${w.max_hp} HP${_spectateHpBar(w.hp, w.max_hp, '#e53935')}</div>
            ${d.last ? `<div style="font-size:0.72rem;opacity:0.75;margin-top:2px;">• ${d.last}</div>` : ''}`;
    } else if (d.kind === 'pvp') {
        title = `⚔️ ${d.p1_name || '?'} vs ${d.p2_name || '?'} (${d.mode || 'pvp'})`;
        body = `
            <div style="font-size:0.78rem;">🟦 ${d.p1_pokemon || '?'} — ${d.p1_hp}/${d.p1_maxhp} HP${_spectateHpBar(d.p1_hp, d.p1_maxhp, '#42a5f5')}</div>
            <div style="font-size:0.78rem;">🟥 ${d.p2_pokemon || '?'} — ${d.p2_hp}/${d.p2_maxhp} HP${_spectateHpBar(d.p2_hp, d.p2_maxhp, '#e53935')}</div>
            <div style="font-size:0.72rem;opacity:0.75;">Round ${d.round || 1}</div>`;
    } else if (d.kind === 'group') {
        const v = d.view || {};
        const rows = (v.combatants || []).map(c => `
            <div style="font-size:0.76rem;">${c.side === 'ally' ? '🟢' : '🔴'} ${c.name}${c.fainted ? ' 💀' : ''} — ${c.hp}/${c.maxHp}${_spectateHpBar(c.hp, c.maxHp, c.side === 'ally' ? '#4caf50' : '#e53935')}</div>`).join('');
        title = `👥 Batalha em Dupla (${v.mode || '2v?'})`;
        body = rows + `<div style="font-size:0.72rem;opacity:0.75;">Rodada ${v.round || 1}</div>`;
    }
    const endTag = d.finished
        ? `<div style="font-size:0.75rem;font-weight:bold;color:var(--accent);margin-top:2px;">🏁 Batalha encerrada${d.winner || d.result ? ` (${d.winner || d.result})` : ''}</div>` : '';
    return `<div style="background:var(--darker,rgba(0,0,0,0.4));border:1px solid var(--card-border,#333);border-radius:8px;padding:0.45rem 0.6rem;margin-bottom:0.4rem;">
        <div style="font-weight:700;font-size:0.82rem;margin-bottom:0.2rem;">${title}</div>${body}${endTag}</div>`;
}

function _ensureSpectatePanel() {
    let box = document.getElementById('spectate-panel');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'spectate-panel';
    box.style.cssText = 'position:fixed;bottom:12px;left:12px;z-index:1500;max-width:300px;font-family:inherit;';
    box.innerHTML = `
        <button id="spectate-toggle" class="btn btn-sm btn-secondary" style="width:100%;"
                onclick="toggleSpectatePanel()">👀 Batalhas da mesa (<span id="spectate-count">0</span>)</button>
        <div id="spectate-list" style="display:none;margin-top:0.35rem;max-height:50vh;overflow-y:auto;"></div>`;
    document.body.appendChild(box);
    return box;
}

function toggleSpectatePanel() {
    _spectateOpen = !_spectateOpen;
    renderSpectatePanel();
}

function renderSpectatePanel() {
    const entries = Object.values(window._spectate);
    const box = _ensureSpectatePanel();
    box.style.display = entries.length ? '' : 'none';
    const count = document.getElementById('spectate-count');
    if (count) count.textContent = entries.length;
    const list = document.getElementById('spectate-list');
    if (!list) return;
    list.style.display = _spectateOpen ? '' : 'none';
    if (_spectateOpen) list.innerHTML = entries.map(_spectateEntryHtml).join('') ||
        '<div style="opacity:0.7;font-size:0.8rem;">Nenhuma batalha rolando agora.</div>';
}

function closeGroupBattle() {
    const ov = document.getElementById('group-battle-overlay');
    if (ov) ov.style.display = 'none';
    _groupBattleView = null;
}

socket.on('group_battle_start', (v) => {
    try { playSound && playSound('levelup'); } catch(e) {}
    renderGroupBattle(v);
});
socket.on('group_battle_update', (v) => renderGroupBattle(v));
socket.on('group_battle_end', (v) => {
    try { playSound && playSound(v.winner === 'ally' ? 'levelup' : 'status'); } catch(e) {}
    renderGroupBattle(v);
});

// ============================================
// DICE ROLLER WITH ANIMATION
// ============================================
function rollDice(sides) {
    const result = Math.floor(Math.random() * sides) + 1;
    animateDice(result, `d${sides}`);
    addBattleLog(`🎲 Rolou d${sides}: <strong>${result}</strong>`);
    socket.emit('dice_roll', { sides, result, player: TRAINER_DATA.name });
}

function rollCustomDice() {
    const input = document.getElementById('dice-custom-input').value.trim();
    const match = input.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (!match) { alert('Formato inválido! Use: 2d6+3'); return; }
    const count = parseInt(match[1]);
    const sides = parseInt(match[2]);
    const mod = match[3] ? parseInt(match[3]) : 0;
    let total = mod;
    let rolls = [];
    for (let i = 0; i < count; i++) {
        const r = Math.floor(Math.random() * sides) + 1;
        rolls.push(r);
        total += r;
    }
    animateDice(total, input);
    addBattleLog(`🎲 Rolou ${input}: [${rolls.join(', ')}]${mod ? (mod > 0 ? '+' : '') + mod : ''} = <strong>${total}</strong>`);
}

function animateDice(result, label) {
    const anim = document.getElementById('dice-animation');
    const text = document.getElementById('dice-result-text');
    anim.innerHTML = '';
    // Create animated dice
    const dice = document.createElement('div');
    dice.className = 'dice-rolling';
    dice.textContent = '🎲';
    anim.appendChild(dice);
    // Animate random numbers
    let count = 0;
    const interval = setInterval(() => {
        dice.textContent = Math.floor(Math.random() * 20) + 1;
        dice.style.transform = `rotate(${Math.random() * 360}deg)`;
        count++;
        if (count > 10) {
            clearInterval(interval);
            dice.textContent = result;
            dice.style.transform = 'rotate(0deg)';
            dice.className = 'dice-final';
            text.innerHTML = `<strong>${label}</strong> → <span class="dice-value">${result}</span>`;
        }
    }, 80);
}

// ============================================
// ENCOUNTER SYSTEM
// ============================================
function filterRouteRegion(region, btn) {
    // A escolha de rota agora é do Mestre (Caçada Aleatória). Mantido como
    // no-op seguro caso alguma UI legada ainda chame.
    const sel = document.getElementById('current-route');
    if (!sel) return;
    document.querySelectorAll('.region-tab').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    let firstMatch = null;
    for (const opt of sel.options) {
        const show = opt.dataset.region === region;
        opt.hidden = !show;
        if (show && !firstMatch) firstMatch = opt;
    }
    if (firstMatch) sel.value = firstMatch.value;
}

async function useEnergyDrink() {
    try {
        const r = await fetch('/player/use-energy-drink', { method: 'POST' });
        const d = await r.json();
        if (d.error) { showNotification(d.error, 'error'); return; }
        updateHuntCounter(d.used, d.limit);
        showNotification(d.message || '🥤 +1 caçada!', 'success');
        // sincroniza a bolsa local (o servidor já consumiu 1)
        const it = (window.bagItems || []).find(i => (i.name || '').toLowerCase() === 'energy drink');
        if (it) {
            it.qty = (it.qty || 1) - 1;
            if (it.qty <= 0) window.bagItems = window.bagItems.filter(i => i !== it);
        }
        if (typeof renderBag === 'function') renderBag();
        refreshEnergyDrinkBtn();
    } catch(e) {}
}

function updateHuntCounter(used, limit) {
    const u = document.getElementById('hunts-used');
    const l = document.getElementById('hunts-limit');
    if (u !== null && used !== undefined) u.textContent = used;
    if (l !== null && limit !== undefined) l.textContent = limit;
}

// ============================================
// ANIMAÇÃO DE D20 DA CAÇADA (teste MANUAL de caçada)
// Overlay auto-contido; mostra o dado rolando e o total bem visível.
// O mestre decide se libera a caçada a partir do total.
// ============================================
function _ensureHuntRollOverlay() {
    let ov = document.getElementById('hunt-roll-overlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'hunt-roll-overlay';
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,0.72);';
    ov.innerHTML = `
      <div id="hunt-roll-card" style="background:var(--card-bg,#1b2233);border:2px solid var(--accent,#ffcb05);border-radius:16px;padding:1.5rem 2rem;text-align:center;max-width:92vw;width:360px;box-shadow:0 12px 40px rgba(0,0,0,0.6);">
        <div style="font-size:0.9rem;opacity:0.85;margin-bottom:0.4rem;">🎲 Teste de Caçada</div>
        <div id="hunt-d20" style="font-size:5rem;font-weight:900;line-height:1;transition:transform 0.1s;color:var(--accent,#ffcb05);text-shadow:0 2px 8px rgba(0,0,0,0.5);">🎲</div>
        <div id="hunt-roll-breakdown" style="margin-top:0.8rem;font-size:0.95rem;min-height:1.4em;"></div>
        <div id="hunt-roll-verdict" style="margin-top:0.6rem;font-size:1.1rem;font-weight:800;min-height:1.4em;"></div>
      </div>`;
    document.body.appendChild(ov);
    return ov;
}

function showHuntRoll(res) {
    // res: {roll, wis_mod, prof, total, manual}. Retorna Promise ao terminar.
    return new Promise((resolve) => {
        const ov = _ensureHuntRollOverlay();
        const d20 = ov.querySelector('#hunt-d20');
        const bd = ov.querySelector('#hunt-roll-breakdown');
        const vd = ov.querySelector('#hunt-roll-verdict');
        bd.innerHTML = ''; vd.innerHTML = '';
        ov.style.display = 'flex';
        try { playSound && playSound('dice'); } catch(e) {}

        const settle = () => {
            const roll = res.roll;
            d20.textContent = roll;
            d20.style.transform = 'rotate(0deg) scale(1)';
            const nat = roll === 20 ? ' <span style="color:#ffd54f;">(NAT 20!)</span>'
                      : roll === 1 ? ' <span style="color:#e53935;">(NAT 1!)</span>' : '';
            d20.style.color = 'var(--accent,#ffcb05)';
            bd.innerHTML = `d20(<strong>${roll}</strong>)${nat} + SAB(${res.wis_mod >= 0 ? '+' : ''}${res.wis_mod}) + Prof(+${res.prof}) = <strong style="font-size:1.15em;">${res.total}</strong>`;
            vd.innerHTML = `📨 Enviado ao Mestre — <span style="color:#66bb6a;">aguarde a liberação da caçada.</span>`;
            try { playSound && playSound('levelup'); } catch(e) {}
            setTimeout(() => { ov.style.display = 'none'; resolve(); }, 1600);
        };

        if (res.manual) {
            // dado físico: sem animação de sorteio, só assenta no valor
            settle();
            return;
        }
        // dado virtual: fase 1 rolando, fase 2 assenta
        let ticks = 0;
        const spin = setInterval(() => {
            d20.textContent = Math.floor(Math.random() * 20) + 1;
            d20.style.transform = `rotate(${Math.random() * 40 - 20}deg) scale(${1 + Math.random() * 0.15})`;
            if (++ticks > 12) { clearInterval(spin); settle(); }
        }, 70);
    });
}

async function rollHuntTest() {
    // Dado físico só com INTENÇÃO EXPLÍCITA (checkbox + valor). Sem o gate,
    // um valor restaurado pelo navegador (bfcache/autofill do celular) fazia
    // TODA rolagem virar "manual" com o número velho — jogador preso num
    // resultado sem perceber (o caso do Nat 1 "travado").
    const physEl = document.getElementById('hunt-physical');
    const manualEl = document.getElementById('hunt-manual-roll');
    const usePhysical = !!(physEl && physEl.checked);
    const manualVal = usePhysical && manualEl && manualEl.value !== ''
        ? parseInt(manualEl.value) : null;
    const body = {};
    if (manualVal !== null && !isNaN(manualVal)) body.manual_roll = manualVal;

    let res;
    try {
        const response = await fetch('/api/hunt/roll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        res = await response.json();
    } catch(e) {
        alert('Erro de conexão ao rolar o teste.');
        return;
    }

    const failBox = document.getElementById('hunt-fail-msg');
    if (failBox) failBox.classList.add('hidden');

    if (res.error) {
        // 403 = muito cansado; 429 = rate limit
        if (res.used !== undefined) updateHuntCounter(res.used, res.limit);
        if (failBox) {
            failBox.style.background = 'rgba(229,57,53,0.15)';
            failBox.style.borderColor = 'rgba(229,57,53,0.4)';
            failBox.innerHTML = `😴 ${res.error}`;
            failBox.classList.remove('hidden');
            failBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
            alert(res.error);
        }
        return;
    }

    updateHuntCounter(res.used, res.limit);
    // desarma o dado físico: 1 marcação = 1 rolagem
    if (manualEl) { manualEl.value = ''; manualEl.disabled = true; }
    if (physEl) physEl.checked = false;
    await showHuntRoll(res);

    // Mostra o resultado persistente + instrução de aguardar o mestre
    if (failBox) {
        failBox.style.background = 'rgba(102,187,106,0.12)';
        failBox.style.borderColor = 'rgba(102,187,106,0.4)';
        failBox.innerHTML = `🎲 Teste de 🧭 Exploração: d20(<strong>${res.roll}</strong>) ${res.skill_mod >= 0 ? '+' : ''}${res.skill_mod}${res.proficient ? ' (prof.)' : ''} = <strong>${res.total}</strong> ` +
            `— 📨 enviado ao Mestre. Aguarde ele liberar a caçada. (${res.used}/${res.limit} usadas hoje)`;
        failBox.classList.remove('hidden');
    }
}

// Defesa contra restauração do navegador (bfcache/autofill): o campo de
// dado físico SEMPRE acorda limpo e desarmado — em load e em pageshow
function _resetPhysicalDice() {
    const m = document.getElementById('hunt-manual-roll');
    const p = document.getElementById('hunt-physical');
    if (m) { m.value = ''; m.disabled = true; }
    if (p) p.checked = false;
}
document.addEventListener('DOMContentLoaded', _resetPhysicalDice);
window.addEventListener('pageshow', _resetPhysicalDice);

async function displayEncounter(encounter) {
    const pokemon = encounter.pokemon;
    
    // Calculate scaled stats for the wild pokemon (o servidor aplica os
    // 🎭 stats de história do mestre, se houver — % por stat)
    try {
        const resp = await fetch('/api/pokemon/stats', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ number: pokemon.number, level: encounter.level,
                                   is_shiny: !!encounter.is_shiny,
                                   stat_mods: encounter.stat_mods || null })
        });
        const scaledStats = await resp.json();
        if (!scaledStats.error) {
            pokemon.hp = scaledStats.hp;
            pokemon.maxHp = scaledStats.maxHp;
            pokemon.ac = scaledStats.ac;
            pokemon.stats = scaledStats.stats;
            pokemon.proficiency = scaledStats.proficiency;
            pokemon.stab = scaledStats.stab;
            encounter.pokemon = pokemon;
        }
    } catch(e) {}
    
    // Check if player can control (for capture preview) — mesmo teto de
    // OBEDIÊNCIA do servidor: (nível do treinador ×5) + 10
    const trainerLevel = TRAINER_DATA.level || 1;
    const maxControlLevel = obedienceCap();
    const canControl = encounter.level <= maxControlLevel;
    
    showElement('encounter-result');

    // Emboscada (nat 1 no teste): banner, sem botão de fugir
    const ambushBadge = document.getElementById('ambush-badge');
    const titleEl = document.getElementById('encounter-title');
    const fleeBtn = document.querySelector('#encounter-result .encounter-actions button[onclick="fleeBattle()"]');
    if (encounter.ambush) {
        ambushBadge?.classList.remove('hidden');
        if (titleEl) titleEl.textContent = '⚠️ Você foi EMBOSCADO!';
        if (fleeBtn) fleeBtn.style.display = 'none';
    } else {
        ambushBadge?.classList.add('hidden');
        if (titleEl) titleEl.textContent = 'Pokémon Selvagem Apareceu!';
        if (fleeBtn) fleeBtn.style.display = '';
    }
    const scInfo = document.getElementById('survival-check-info');
    if (scInfo) {
        scInfo.innerHTML = encounter.ambush
            ? '💀 <strong>Emboscada!</strong> Encontro perigoso — sem fuga fácil.'
            : (encounter.random_hunt || encounter.hunt_mode
                ? '🎲 Caçada liberada pelo Mestre.' : '');
        // 🎭 stats de história: o jogador só sente que há algo estranho
        if (encounter.stat_mods && Object.keys(encounter.stat_mods).length) {
            scInfo.innerHTML += ' <span style="color:var(--accent);">🌀 Há algo fora do comum neste Pokémon...</span>';
        }
    }

    document.getElementById('wild-pokemon-name').textContent = `${pokemon.name} #${String(pokemon.number).padStart(3, '0')}`;
    document.getElementById('wild-pokemon-level').textContent = encounter.level;
    document.getElementById('wild-pokemon-hp').textContent = pokemon.hp;
    const wSpe = document.getElementById('wild-pokemon-spe');
    if (wSpe) wSpe.textContent = pokemon.stats?.SPE ?? '?';
    document.getElementById('wild-pokemon-types').innerHTML = formatTypes(pokemon.types);
    const sprite = document.getElementById('wild-pokemon-sprite');
    sprite.src = getPokemonSpriteUrl(pokemon.number, encounter.is_shiny);
    sprite.alt = pokemon.name;
    sprite.classList.toggle('sprite-shiny', !!encounter.is_shiny);
    const shinyBadge = document.getElementById('shiny-badge');
    encounter.is_shiny ? shinyBadge.classList.remove('hidden') : shinyBadge.classList.add('hidden');
    
    // Show control warning
    if (!canControl) {
        addBattleLog(`⚠️ <strong>Atenção:</strong> Este Pokémon é Nv.${encounter.level} — seu limite é Nv.${maxControlLevel} (Treinador Nv.${trainerLevel}). Você pode batalhar mas NÃO controlar se capturar.`);
    }
    
    // Populate team select (☠️ acima do teto de obediência = desabilitado)
    const select = document.getElementById('send-pokemon');
    select.innerHTML = playerTeam.length === 0
        ? '<option value="">Sem Pokémon no time</option>'
        : playerTeam.map((p, i) => {
            const obeys = pokeObeys(p);
            return `<option value="${i}" ${obeys ? '' : 'disabled'}>${p.nickname || p.name} Nv.${p.level}${obeys ? '' : ' ☠️ não obedece'}</option>`;
        }).join('');
    // primeiro obediente pré-selecionado (o disabled não deve ficar como valor)
    const firstOk = playerTeam.findIndex(p => pokeObeys(p));
    if (firstOk >= 0) select.value = String(firstOk);
}

// ── OBEDIÊNCIA (espelho do servidor): Pokémon acima de (nível do treinador
// ×5) + 10 não obedece — não entra em batalha (o servidor é a autoridade)
function obedienceCap() {
    return ((parseInt(TRAINER_DATA.level) || 1) * 5) + 10;
}
function pokeObeys(p) {
    return (parseInt(p?.level) || 1) <= obedienceCap();
}

// ============================================
// BATTLE SYSTEM (FULL)
// ============================================
async function startBattle() {
    if (!currentEncounter) return;
    const selectEl = document.getElementById('send-pokemon');
    const selectIdx = parseInt(selectEl.value) || 0;
    let playerPokemon = playerTeam[selectIdx];
    
    // Fallback if no valid pokemon in team
    if (!playerPokemon || !playerPokemon.name) {
        if (playerTeam.length > 0) {
            playerPokemon = playerTeam[0];
        } else {
            alert('Você não tem Pokémon no time!');
            return;
        }
    }
    
    await _enrichPlayerPokemon(playerPokemon);

    const enemy = currentEncounter.pokemon;

    // Notify master with full pokemon data
    socket.emit('start_encounter', {
        pokemon: enemy, level: currentEncounter.level,
        is_shiny: currentEncounter.is_shiny, route_id: currentEncounter.route_id,
        player_pokemon: playerPokemon.nickname || playerPokemon.name,
        player_pokemon_idx: parseInt(selectIdx) || 0,
        wild_moves: currentEncounter.wild_moves || []
    });

    // Auto-roll initiative (no longer needs master)
    socket.emit('roll_initiative', { player_id: null, auto: true });

    await _fillBattleUI(playerPokemon);
}

// Completa o Pokémon do jogador com dados da API (number/stats/moves/AC) —
// usado no início de batalha e na reidratação pós-refresh.
async function _enrichPlayerPokemon(playerPokemon) {
    try {
        const searchName = playerPokemon.name;
        const resp = await fetch(`/api/pokemon?search=${encodeURIComponent(searchName)}`);
        const results = await resp.json();
        if (results.length > 0) {
            const api = results[0];
            playerPokemon.number = api.number;
            if (!playerPokemon.types || playerPokemon.types.length === 0) playerPokemon.types = api.types;
            if (!playerPokemon.speed) playerPokemon.speed = api.speed;
            // lista vazia [] é truthy — sem o length check, Ghost salvo pela ficha
            // (immunities: []) nunca recebia a imunidade a Normal/Fighting da espécie
            if (!playerPokemon.vulnerabilities?.length) playerPokemon.vulnerabilities = api.vulnerabilities;
            if (!playerPokemon.resistances?.length) playerPokemon.resistances = api.resistances;
            if (!playerPokemon.immunities?.length) playerPokemon.immunities = api.immunities;
            if (!playerPokemon.moves || playerPokemon.moves.length === 0) {
                // levelMoves usa a escala de nível de TREINADOR (1-20) nos
                // dados → nível de Pokémon = chave ×5 (igual ao servidor)
                const iniciais = [...(api.startingMoves || [])];
                let aprendidos = [];
                if (api.levelMoves) {
                    for (const [lv, m] of Object.entries(api.levelMoves)) {
                        if (parseInt(lv) * 5 <= (playerPokemon.level || 1)) aprendidos.push(...m);
                    }
                }
                aprendidos = aprendidos.filter(m => !iniciais.includes(m));
                // GARANTE os iniciais no moveset (o slice(-4) antigo os
                // descartava — Machop 'esquecia' Low Kick) e completa com
                // os aprendidos mais recentes
                const nIni = Math.min(2, iniciais.length, 4 - Math.min(2, aprendidos.length));
                const base = iniciais.slice(0, Math.max(nIni, 4 - aprendidos.length));
                playerPokemon.moves = [...base, ...aprendidos.slice(-(4 - base.length))].slice(0, 4);
            }
            
            // Apply level scaling to player's pokemon
            const scaledResp = await fetch('/api/pokemon/stats', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ number: api.number, level: playerPokemon.level || 1, is_shiny: !!playerPokemon.is_shiny })
            });
            const scaled = await scaledResp.json();
            if (!scaled.error) {
                playerPokemon.stats = applyNatureToStats(scaled.stats, playerPokemon.nature);
                playerPokemon.maxHp = scaled.maxHp;
                playerPokemon.currentHp = Math.min(playerPokemon.currentHp || scaled.hp, scaled.maxHp);
                playerPokemon.ac = scaled.ac;
                playerPokemon.proficiency = scaled.proficiency;
                playerPokemon.stab = scaled.stab;
            }
        }
    } catch(e) { console.error('API fetch failed:', e); }
}

// Monta toda a UI de batalha a partir de currentEncounter + playerPokemon.
// Também é usada pela reidratação pós-refresh (resumeActiveBattle) — por
// isso NÃO emite start_encounter nem roll_initiative aqui dentro (o gate de
// pending_encounters do servidor negaria e o battle_state seria resetado).
async function _fillBattleUI(playerPokemon) {
    const enemy = currentEncounter.pokemon;

    // Switch to battle tab
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelector('[data-tab="battle"]').classList.add('active');
    document.getElementById('tab-battle').classList.add('active');

    // Show battle area
    hideElement('no-battle-msg');
    showElement('battle-area');
    hideElement('encounter-result');
    battleActive = true;
    window.wildFainted               = false;
    window.currentTurn               = null;
    window._permadeathTriggered      = false;
    window._playerFaintLogged        = false;
    window._masterBallCapture        = false;
    window._wildIntimidateMod        = 0;
    window._playerTrapped            = false;
    window._playerTrappedBy          = null;
    window._enemyTrapped             = false;
    window._enemyTrappedBy           = null;
    window._wildIsActing             = false;
    window.wildPokemonStatus         = null;
    window.playerPokemonStatus       = null;
    window._playerPreTurnStatusDamage = 0;
    window._wildPreTurnStatusDamage   = 0;
    window.playerAccuracyMod         = 0;
    window.wildAccuracyMod           = 0;
    window._postFaintShown           = false;
    window.playerDodging             = false;
    window.playerDefenseMode         = 1;
    updateDefenseModeButton();
    window._lastStatusInflicted      = null;
    window._wildStatusApplied        = null;
    clearTurnCountdown();

    // Emboscada: o jogador não consegue trocar/fugir facilmente
    if (currentEncounter?.ambush) {
        window._playerTrapped = true;
        window._playerTrappedBy = 'Emboscada';
    }

    // Store current battle data (with currentHp tracked in state, not just DOM)
    enemy.currentHp = enemy.hp;
    window.currentBattleData = { enemy, playerPokemon, level: currentEncounter.level };

    // Fire battle transition, then fill data
    await playBattleTransition();
    showBattlePanel('menu');

    // Fill enemy data
    const enemySpriteUrl = getPokemonSpriteUrl(enemy.number, currentEncounter.is_shiny);
    const enemySpriteEl = document.getElementById('battle-enemy-sprite');
    enemySpriteEl.src = enemySpriteUrl;
    enemySpriteEl.classList.toggle('sprite-shiny', !!currentEncounter.is_shiny);
    battleSpriteEnter('battle-enemy-sprite', 'enemy');
    // Tema "valorant": a energia do lado selvagem segue o TIPO primário
    // (data-wild-type → --wild-energy no CSS). Inofensivo nos outros temas.
    const _ba = document.getElementById('battle-area');
    if (_ba) _ba.setAttribute('data-wild-type', String((enemy.types || [])[0] || '').toLowerCase());
    document.getElementById('battle-enemy-name-full').textContent = enemy.name;
    document.getElementById('battle-enemy-level-badge').textContent = `Nv.${currentEncounter.level}`;
    document.getElementById('battle-enemy-types').innerHTML = formatTypes(enemy.types);
    document.getElementById('battle-enemy-hp-text-full').textContent = `${enemy.hp}/${enemy.hp} HP`;
    // mata qualquer tween de dreno em voo da batalha anterior antes do reset
    // cru (C8 — overwrite:'auto' do GSAP não enxerga escrita direta de style)
    const _ehpBar = document.getElementById('battle-enemy-hp-bar-full');
    if (window.gsap) gsap.killTweensOf(_ehpBar);
    _ehpBar.style.width = '100%';
    const eac = document.getElementById('battle-enemy-ac'); if (eac) eac.textContent = enemy.stats?.SPE ?? '?';
    const espd = document.getElementById('battle-enemy-speed'); if (espd) espd.textContent = enemy.speed || '30ft';

    // Enemy stats
    const enemyStats = document.getElementById('battle-enemy-stats');
    if (enemy.stats) {
        enemyStats.innerHTML = Object.entries(enemy.stats).map(([k,v]) => 
            `<span>${k} <strong>${v}</strong></span>`
        ).join('');
    }

    // Enemy moves - use wild_moves from encounter (pre-randomized 4 moves)
    const enemyMoves = document.getElementById('battle-enemy-moves');
    const allEnemyMoves = currentEncounter.wild_moves || [...(enemy.startingMoves || [])].slice(0, 4);
    enemyMoves.innerHTML = allEnemyMoves.map(m => `<span class="move-btn">${m}</span>`).join('');

    // Enemy ability
    const abilityEl = document.getElementById('battle-enemy-ability');
    if (enemy.ability) abilityEl.textContent = `${enemy.ability.name}: ${enemy.ability.description}`;
    else if (enemy.hiddenAbility) abilityEl.textContent = `${enemy.hiddenAbility.name}: ${enemy.hiddenAbility.description}`;
    else abilityEl.textContent = '-';

    // Fill player pokemon data
    const pNum = playerPokemon.number || 0;
    const playerSpriteUrl = pNum ? getPokemonSpriteUrl(pNum, playerPokemon.is_shiny) : '';
    console.log('SPRITE player:', pNum, playerSpriteUrl);
    const playerSpriteEl = document.getElementById('battle-player-sprite');
    playerSpriteEl.src = playerSpriteUrl;
    playerSpriteEl.classList.toggle('sprite-shiny', !!playerPokemon.is_shiny);
    battleSpriteEnter('battle-player-sprite', 'player');
    // v3: espelhos locais de cooldown/momentum começam limpos
    window._playerCooldowns = {}; window._playerMomentum = 0; window._playerLastMove = null;
    _renderMomentumBadge();
    document.getElementById('battle-player-name-full').textContent = playerPokemon.nickname || playerPokemon.name;
    const plvlBadge = document.getElementById('battle-player-level-badge');
    if (plvlBadge) plvlBadge.textContent = `Nv.${playerPokemon.level}`;
    document.getElementById('battle-player-types').innerHTML = formatTypes(playerPokemon.types || []);
    const pHp = playerPokemon.currentHp || playerPokemon.maxHp || 20;
    const pMax = playerPokemon.maxHp || 20;
    document.getElementById('battle-player-hp-text-full').textContent = `${pHp}/${pMax} HP`;
    setHpBar('battle-player-hp-bar-full', pHp, pMax);
    document.getElementById('battle-player-ac').textContent = playerPokemon.ac || 10;
    document.getElementById('battle-player-speed').textContent = playerPokemon.speed || '30ft';

    // Player stats
    const playerStats = document.getElementById('battle-player-stats');
    if (playerPokemon.stats) {
        playerStats.innerHTML = Object.entries(playerPokemon.stats).map(([k,v]) => 
            `<span>${k} <strong>${v}</strong></span>`
        ).join('');
    }

    // Player moves (clickable - with tooltips and auto damage)
    const playerMovesEl = document.getElementById('battle-player-moves');
    const pMoves = playerPokemon.moves || [];
    await loadMovesData(pMoves.concat(allEnemyMoves));
    playerMovesEl.innerHTML = pMoves.map(m => renderMoveButton(m, true)).join('');
    
    // Also render enemy moves with tooltips
    enemyMoves.innerHTML = allEnemyMoves.map(m => renderMoveButton(m, false)).join('');

    // Clear battle log
    document.getElementById('battle-log-full').innerHTML = `<p>⚔️ Batalha iniciada! ${playerPokemon.nickname || playerPokemon.name} vs ${enemy.name} selvagem!</p><p>⏳ Rolando iniciativa...</p>`;
    if (currentEncounter?.ambush) {
        addBattleLog('⚠️ <strong>EMBOSCADA!</strong> O selvagem te pegou desprevenido — não dá para trocar de Pokémon nem fugir facilmente!');
    }

    // Check mega availability
    megaUsedThisBattle = false;
    checkMegaAvailable();
}

// ============================================================
// Reidratação pós-refresh: se o servidor ainda tem uma batalha ativa
// deste jogador (encontro 1v1 ou batalha em dupla), remonta a UI sem
// reiniciar o combate — NÃO emite start_encounter (o gate de
// pending_encounters negaria e o battle_state seria zerado).
// ============================================================
async function resumeActiveBattle() {
    let d = null;
    try {
        const r = await fetch('/player/battle/active');
        if (!r.ok) return;
        d = await r.json();
    } catch (e) { return; }
    if (!d) return;

    // Batalha em dupla: a view do servidor já é o formato do overlay.
    // _groupBattleView zerado ANTES do render: o _gbApplyFx anima o diff
    // entre o estado velho e o novo — num resync (refresh/reconexão) isso
    // dispararia tremor/dano de tudo que aconteceu enquanto estivemos fora.
    if (d.group_battle) {
        try {
            _groupBattleView = null;
            renderGroupBattle(d.group_battle);
        } catch (e) { console.error('resume grupo falhou:', e); }
    }

    // 🎯 teste de captura fora de batalha pendente sobrevive ao refresh
    if (d.capture_test) {
        try { showCaptureTest(d.capture_test); } catch (e) {}
    }

    const enc = d.encounter;
    if (!enc || !enc.pokemon) return;

    currentEncounter = {
        pokemon: enc.pokemon,
        level: enc.level,
        is_shiny: enc.is_shiny,
        route_id: enc.route_id,
        wild_moves: enc.wild_moves || []
    };
    if (typeof d.wild_auto !== 'undefined') window._wildAuto = d.wild_auto !== false;

    // Mesmo Pokémon que estava em campo (idx salvo no encontro);
    // fallback: primeiro vivo do time
    let idx = parseInt(enc.player_pokemon_idx);
    if (isNaN(idx) || !playerTeam[idx]) {
        idx = playerTeam.findIndex(p => (p.currentHp === undefined || p.currentHp > 0));
        if (idx < 0) idx = 0;
    }
    const playerPokemon = playerTeam[idx];
    if (!playerPokemon || !playerPokemon.name) return;

    await _enrichPlayerPokemon(playerPokemon);
    await _fillBattleUI(playerPokemon);

    // Reaplica o battle_state salvo (HP/status/estágios/turno) por cima
    // da UI recém-montada — mesmo formato do handler de battle_update
    const bs = enc.battle_state || {};
    const eMax = bs.wild_hp_max || currentEncounter.pokemon.hp;
    const eCur = (bs.wild_hp_current !== undefined && bs.wild_hp_current !== null) ? bs.wild_hp_current : eMax;
    if (window.currentBattleData?.enemy) window.currentBattleData.enemy.currentHp = eCur;
    setHpBar('battle-enemy-hp-bar-full', eCur, eMax);
    document.getElementById('battle-enemy-hp-text-full').textContent = `${eCur}/${eMax} HP`;
    const pMax = bs.player_hp_max || playerPokemon.maxHp || 20;
    const pCur = (bs.player_hp_current !== undefined && bs.player_hp_current !== null)
        ? bs.player_hp_current : (playerPokemon.currentHp ?? pMax);
    setHpBar('battle-player-hp-bar-full', pCur, pMax);
    document.getElementById('battle-player-hp-text-full').textContent = `${pCur}/${pMax} HP`;
    if (window.currentBattleData?.playerPokemon) window.currentBattleData.playerPokemon.currentHp = Math.max(0, pCur);

    if (bs.wild_status) {
        window.wildPokemonStatus = typeof bs.wild_status === 'string'
            ? { condition: bs.wild_status, turns_active: 0 } : bs.wild_status;
    }
    if (bs.player_status) {
        window.playerPokemonStatus = typeof bs.player_status === 'string'
            ? { condition: bs.player_status, turns_active: 0 } : bs.player_status;
    }
    try { updateStatusDisplay(); } catch (e) {}

    if (bs.wild_stat_stages !== undefined) window._wildStages = bs.wild_stat_stages;
    if (bs.player_stat_stages !== undefined) window._playerStages = bs.player_stat_stages;
    try { updateWildStageBadges(window._wildStages, window._playerStages); } catch (e) {}

    if (bs.player_defense_mode) {
        window.playerDefenseMode = bs.player_defense_mode;
        try { updateDefenseModeButton(); } catch (e) {}
    }

    const roundDisplay = document.getElementById('battle-round-display');
    if (roundDisplay) roundDisplay.textContent = `⚔️ Round ${bs.round || 1}`;

    const log = document.getElementById('battle-log-full');
    if (log) log.innerHTML = `<p>🔄 <strong>Batalha retomada</strong> — ${playerPokemon.nickname || playerPokemon.name} vs ${currentEncounter.pokemon.name} selvagem (Round ${bs.round || 1}).</p>`;

    if (eCur <= 0) {
        // Selvagem já estava a 0 HP (janela de captura pós-derrota)
        window.wildFainted = true;
        window.currentTurn = 'player';
        updateTurnUI();
        addBattleLog('💀 O selvagem está desmaiado — você pode tentar capturá-lo.');
        return;
    }

    if (!bs.initiative_rolled) {
        // Refresh antes da iniciativa: rola agora (o servidor tem guarda
        // de dedup em initiative_rolled, então não há rolagem dupla)
        socket.emit('roll_initiative', { player_id: null, auto: true });
        return;
    }

    window.currentTurn = bs.turn || 'player';
    updateTurnUI();
    const turnDisplay = document.getElementById('battle-turn-display');
    if (turnDisplay) turnDisplay.textContent = window.currentTurn === 'player' ? '🟢 Seu turno' : '🔴 Turno do oponente';
    if (window.currentTurn === 'wild' && pCur > 0) {
        if (window._wildAuto === false) {
            addBattleLog('⏳ <em>Modo manual: aguardando o Mestre jogar o turno do selvagem…</em>');
        } else {
            setTimeout(() => wildPokemonAutoAttack(), 1500);
        }
    }
}

// Listen for initiative result
socket.on('initiative_result', (data) => {
    addBattleLog(`🎲 Iniciativa - Você: <strong>${data.player_initiative}</strong> (SPE ${data.player_mod >= 0 ? '+' : ''}${data.player_mod}) | Selvagem: <strong>${data.wild_initiative}</strong> (SPE ${data.wild_mod >= 0 ? '+' : ''}${data.wild_mod})`);
    if (data.upset) addBattleLog(`💨 <strong>Virada lendária!</strong> O mais lento agiu primeiro contra todas as probabilidades (20 natural vs 1 natural)!`);
    addBattleLog(`➡️ <strong>${data.first_turn === 'player' ? 'Você começa!' : 'Pokémon Selvagem começa!'}</strong>`);
    // Show on-enter ability messages
    if (data.on_enter_abilities?.length) {
        data.on_enter_abilities.forEach(msg => addBattleLog(`✨ <em>${msg}</em>`));
    }
    if (data.weather) {
        const weatherNames = { sun:'☀️ Sol forte!', rain:'🌧️ Chuva forte!', sandstorm:'🌪️ Tempestade de areia!', hail:'❄️ Granizo!' };
        addBattleLog(`🌤️ <strong>${weatherNames[data.weather] || data.weather}</strong>`);
        window.currentWeather = data.weather;
    }
    window.currentTurn = data.first_turn;
    updateTurnUI();
    if (data.wild_auto !== undefined) window._wildAuto = !!data.wild_auto;
    if (data.first_turn === 'wild') {
        if (window._wildAuto === false) {
            addBattleLog('⏳ <em>Modo manual: aguardando o Mestre jogar o turno do selvagem…</em>');
        } else {
            setTimeout(() => wildPokemonAutoAttack(), 1500);
        }
    }
});

// 🔥 O mestre fortaleceu o selvagem (bônus secreto de %): atualiza HP e clima
socket.on('enemy_boosted', (d) => {
    if (battleActive && typeof d.wild_hp_max === 'number') {
        if (window.currentBattleData?.enemy) {
            window.currentBattleData.enemy.maxHp = d.wild_hp_max;
            window.currentBattleData.enemy.currentHp = d.wild_hp_current;
        }
        const txt = document.getElementById('battle-enemy-hp-text-full');
        if (txt) txt.textContent = `${d.wild_hp_current}/${d.wild_hp_max} HP`;
        setHpBar('battle-enemy-hp-bar-full', d.wild_hp_current, d.wild_hp_max);
        try { addBattleLog(d.message); } catch (e) {}
        try { FX.callout && FX.callout('🔥 AURA INTENSA!', 'danger'); } catch (e) {}
        try { FX.hitShake && FX.hitShake(document.getElementById('battle-enemy-sprite')); } catch (e) {}
    }
});

// Mestre ligou/desligou o modo automático no meio da sessão
socket.on('auto_mode_changed', (data) => {
    window._wildAuto = !!data.enabled;
    if (battleActive) {
        addBattleLog(data.enabled
            ? '🤖 <em>Modo automático religado — o selvagem volta a agir sozinho.</em>'
            : '🎭 <em>Modo manual: o Mestre passa a conduzir o selvagem.</em>');
        // se já era o turno do selvagem, destrava o auto-attack agora
        if (data.enabled && window.currentTurn === 'wild') {
            setTimeout(() => wildPokemonAutoAttack(), 800);
        }
    }
});

// Listen for battle updates
socket.on('battle_update', (data) => {
    const bs = data.battle_state;
    const prevEnemyHp = parseInt(document.getElementById('battle-enemy-hp-text-full')?.textContent) || bs.wild_hp_current;
    const prevPlayerHp = parseInt(document.getElementById('battle-player-hp-text-full')?.textContent) || bs.player_hp_current;

    // Update HP bars (also keep enemy.currentHp in sync as authoritative source)
    // prevHp aciona o FX de dano (flash + rastro vermelho do HP perdido)
    if (window.currentBattleData?.enemy) window.currentBattleData.enemy.currentHp = bs.wild_hp_current;
    setHpBar('battle-enemy-hp-bar-full', bs.wild_hp_current, bs.wild_hp_max, prevEnemyHp);
    document.getElementById('battle-enemy-hp-text-full').textContent = `${bs.wild_hp_current}/${bs.wild_hp_max} HP`;
    setHpBar('battle-player-hp-bar-full', bs.player_hp_current, bs.player_hp_max, prevPlayerHp);
    document.getElementById('battle-player-hp-text-full').textContent = `${bs.player_hp_current}/${bs.player_hp_max} HP`;

    // Hit flash & sounds + número de dano flutuante
    if (data.damage > 0) {
        const _crit = /cr[ií]t/i.test(String(data.action_log || ''));
        if (data.action_by === 'player' && bs.wild_hp_current < prevEnemyHp) {
            battleSpriteHit('battle-enemy-sprite');
            hpBarShake(document.querySelector('.enemy-side .hp-bar-container'));
            if (window.FX && FX.damagePop) FX.damagePop(
                document.getElementById('battle-enemy-sprite'),
                `-${prevEnemyHp - bs.wild_hp_current}`, _crit ? 'crit' : 'dmg');
            playSound('hit');
        } else if (data.action_by === 'master' && bs.player_hp_current < prevPlayerHp) {
            battleSpriteHit('battle-player-sprite');
            hpBarShake(document.querySelector('.player-side .hp-bar-container'));
            if (window.FX && FX.damagePop) FX.damagePop(
                document.getElementById('battle-player-sprite'),
                `-${prevPlayerHp - bs.player_hp_current}`, _crit ? 'crit' : 'dmg');
            playSound('hit');
        }
    }

    // Keep active pokémon's HP in sync with battle state in real-time
    if (window.currentBattleData?.playerPokemon) {
        window.currentBattleData.playerPokemon.currentHp = Math.max(0, bs.player_hp_current);
        const activePoke = window.currentBattleData.playerPokemon;
        const teamIdx = playerTeam.findIndex(p =>
            (p.nickname || p.name) === (activePoke.nickname || activePoke.name) && p.level === activePoke.level
        );
        if (teamIdx >= 0) playerTeam[teamIdx].currentHp = Math.max(0, bs.player_hp_current);
    }

    // Log da ação — o SERVIDOR é a fonte única (recalcula dano do selvagem).
    // O cliente não loga mais o próprio dano do selvagem (evita número duplo
    // e divergente); mostramos o log detalhado autoritativo do servidor.
    if (data.action_by === 'player' && data.action_log) {
        addBattleLog(`🟢 <strong>${data.move_name}</strong>: ${data.action_log}`);
        // v3: registra cooldown (do server_calc) e momentum do MEU golpe
        if (data.action_type === 'attack' && data.move_name && !data.server_calc?.is_status) {
            _trackPlayerMoveUse(data.move_name, data.server_calc?.cooldown || 0);
        }
    } else if (data.action_by !== 'player') {
        if (data.action_log) {
            addBattleLog(`🔴 Selvagem usou <strong>${data.move_name}</strong>: ${data.action_log}`);
        } else {
            let msg = `🔴 Selvagem usou <strong>${data.move_name}</strong>`;
            if (data.damage > 0) msg += ` → ${data.damage} de dano!`;
            if (data.heal > 0) msg += ` → curou ${data.heal} HP!`;
            if (data.status_effect) msg += ` → ${data.status_effect}!`;
            if (data.message) msg += ` <em>(${data.message})</em>`;
            addBattleLog(msg);
        }
    }
    // Show ability trigger from server
    if (data.ability_trigger) {
        addBattleLog(`🛡️ <strong>Habilidade</strong>: ${data.ability_trigger.message}`);
    }
    // Habilidade de contato (Static, Rough Skin...) do defensor
    if (data.contact_trigger) {
        addBattleLog(`🖐️ <strong>Contato</strong>: ${data.contact_trigger.message}`);
    }

    // Sync status from server (source of truth)
    if (bs.wild_status && !window.wildPokemonStatus) {
        const ws = typeof bs.wild_status === 'string'
            ? { condition: bs.wild_status, turns_active: 0 }
            : bs.wild_status;
        window.wildPokemonStatus = ws;
        const cond = window.statusEffectsData?.conditions?.[ws.condition];
        if (cond) addBattleLog(`${cond.icon} Pokémon selvagem ficou <strong>${cond.name}</strong>!`);
        updateStatusDisplay();
    }
    if (bs.player_status && !window.playerPokemonStatus) {
        const ps = typeof bs.player_status === 'string'
            ? { condition: bs.player_status, turns_active: 0 }
            : bs.player_status;
        window.playerPokemonStatus = ps;
        const cond = window.statusEffectsData?.conditions?.[ps.condition];
        if (cond) addBattleLog(`${cond.icon} Seu Pokémon ficou <strong>${cond.name}</strong>! ${cond.description}`);
        updateStatusDisplay();
    }

    // Update round counter display (log bar + scene badge)
    const roundDisplay = document.getElementById('battle-round-display');
    const turnDisplay = document.getElementById('battle-turn-display');
    if (roundDisplay) roundDisplay.textContent = `⚔️ Round ${bs.round || 1}`;
    if (turnDisplay) turnDisplay.textContent = bs.turn === 'player' ? '🟢 Seu turno' : '🔴 Turno do oponente';

    // Update turn
    window.currentTurn = bs.turn;
    updateTurnUI();

    // Wild Pokemon auto-attack when it's their turn (modo manual: o Mestre conduz)
    if (data.wild_auto !== undefined) window._wildAuto = !!data.wild_auto;
    if (bs.turn === 'wild' && bs.wild_hp_current > 0 && bs.player_hp_current > 0 && !window.wildFainted && !window._wildIsActing) {
        if (window._wildAuto === false) {
            addBattleLog('⏳ <em>Aguardando o Mestre jogar o turno do selvagem…</em>');
        } else {
            setTimeout(() => wildPokemonAutoAttack(), 1200);
        }
    }

    // Badges de buff/debuff acumulados (fonte: servidor)
    if (bs.wild_stat_stages !== undefined) window._wildStages = bs.wild_stat_stages;
    if (bs.player_stat_stages !== undefined) window._playerStages = bs.player_stat_stages;
    updateWildStageBadges(window._wildStages, window._playerStages);

    // Check faint
    if (bs.wild_hp_current <= 0) {
        clearTurnCountdown();
        battleSpriteFaint('battle-enemy-sprite');
        playSound('faint');
        addBattleLog(`<strong>💀 Pokémon Selvagem desmaiou!</strong>`);
        window.currentTurn = 'player';
        window.wildFainted = true;
        document.querySelectorAll('#battle-player-moves .selectable-move').forEach(btn => {
            btn.style.opacity = '0.3';
            btn.style.pointerEvents = 'none';
        });
        document.getElementById('btn-pass-turn')?.classList.add('hidden');
        document.getElementById('btn-switch-pokemon')?.classList.add('hidden');
        if (!window._postFaintShown) {
            window._postFaintShown = true;
            showPostFaintPanel();
        }
    }
    if (bs.player_hp_current <= 0 && bs.player_hp_current > -30 && !window._playerFaintLogged) {
        window._playerFaintLogged = true;
        battleSpriteFaint('battle-player-sprite');
        playSound('faint');
        addBattleLog(`<strong>😵 Seu Pokémon desmaiou!</strong>`);
    }
    if (bs.player_hp_current > 0) {
        window._playerFaintLogged = false;
    }
    // Morte permanente: HP chegou a -30 ou abaixo
    if (bs.player_hp_current <= -30 && !window._permadeathTriggered) {
        window._permadeathTriggered = true;
        triggerPermanentDeath();
    }
});

function updateTurnUI() {
    const moveBtns = document.querySelectorAll('#battle-player-moves .selectable-move');
    const passBtn = document.getElementById('btn-pass-turn');
    if (window.currentTurn === 'player') {
        moveBtns.forEach(btn => { btn.style.opacity = '1'; btn.style.pointerEvents = 'auto'; });
        if (passBtn) passBtn.classList.remove('hidden');
        if (battleActive && !window.wildFainted) startTurnCountdown();
    } else {
        moveBtns.forEach(btn => { btn.style.opacity = '0.5'; btn.style.pointerEvents = 'none'; });
        if (passBtn) passBtn.classList.add('hidden');
        clearTurnCountdown();
    }
}

// Fetch move data for tooltips
async function loadMovesData(moveNames) {
    const toFetch = moveNames.filter(m => !MOVES_CACHE[m]);
    if (toFetch.length > 0) {
        try {
            const resp = await fetch('/api/moves/batch', {
                method: 'POST', headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({moves: toFetch})
            });
            const data = await resp.json();
            Object.assign(MOVES_CACHE, data);
        } catch(e) {}
    }
}

// v3: TODOS os golpes em recarga? A ação deve chegar ao servidor, que a
// converte em RODADA DE FÔLEGO (turno passa, recargas −1) — sem isso um
// moveset de poucos golpes fortes travava para sempre.
function _allMovesOnCooldown(moves, cds) {
    const list = (moves || []).filter(Boolean);
    if (!list.length) return false;
    return list.every(mv => ((cds || {})[mv.toLowerCase()] || 0) > 0);
}

// Linha mecânica v3 gerada em RUNTIME a partir da Tabela Mestra (sempre
// sincronizada com battle_math; o texto antigo do move vira flavor).
function moveMechanicsLine(m) {
    if (!m || !m.power_num) return '';
    const [n, sides] = BattleMath.v3DiceBase(m.power_num);
    // recarga REAL do servidor: máx(POW, sustain do dreno) — Mega Drain
    // (POW 40) tem recarga 1 pelo dreno mesmo abaixo do degrau de POW 55
    const cd = BattleMath.v3MoveCooldown(m.power_num, m.drain || 0);
    const acc = (m.accuracy == null) ? 'certeiro' : `ACC ${m.accuracy}%`;
    return `v3: POW ${m.power_num} → ${n}d${sides} · ${acc}`
         + (cd ? ` · recarga ${cd}` : '');
}

function getMoveTooltip(moveName) {
    const m = MOVES_CACHE[moveName];
    if (!m) return moveName;
    let tip = `<strong>${m.name}</strong> [${m.type}]`;
    const mech = moveMechanicsLine(m);
    if (mech) tip += `\n${mech}`;
    if (m.range) tip += `\nAlcance: ${m.range}`;
    if (m.description) tip += `\n${m.description}`;
    return tip;
}

function renderMoveButton(moveName, clickable) {
    const m = MOVES_CACHE[moveName] || {};
    const typeClass = m.type ? `type-${m.type.toLowerCase()}` : '';
    // dados derivados da Tabela Mestra v3 (não do baseDamage 5e antigo)
    const dmgLabel = m.power_num
        ? ` (${BattleMath.v3DiceBase(m.power_num).join('d')})`
        : (m.baseDamage ? ` (${m.baseDamage})` : '');
    const catIcon = m.category === 'special' ? '✨' : m.category === 'status' ? '◉' : '⚔️';
    const escapedName = moveName.replace(/'/g, "\\'");
    // v3: badge/trava de cooldown
    const cdLeft = (window._playerCooldowns || {})[moveName.toLowerCase()] || 0;

    if (clickable && cdLeft > 0) {
        // continua clicável: com outros golpes livres o clique só avisa a
        // recarga; com TUDO em recarga vira a rodada de FÔLEGO no servidor
        return `<span class="move-btn ${typeClass}" style="opacity:0.45;"
                      data-move="${moveName}"
                      onclick="handleMoveTap('${escapedName}')"
                      onmouseenter="showMoveTooltip(event, '${escapedName}')"
                      onmouseleave="hideMoveTooltip()"
                      title="Em cooldown: ${cdLeft} rodada(s)"
                >⏳ ${moveName} (${cdLeft})</span>`;
    }
    if (clickable) {
        return `<span class="move-btn selectable-move ${typeClass}"
                      data-move="${moveName}"
                      onclick="handleMoveTap('${escapedName}')"
                      onmouseenter="showMoveTooltip(event, '${escapedName}')"
                      onmouseleave="hideMoveTooltip()"
                      ontouchstart="startMoveHold(event, '${escapedName}')"
                      ontouchend="endMoveHold(event, '${escapedName}')"
                      ontouchcancel="cancelMoveHold()"
                >${catIcon} ${moveName}${dmgLabel}</span>`;
    }
    return `<span class="move-btn ${typeClass}"
                  onmouseenter="showMoveTooltip(event, '${escapedName}')"
                  onmouseleave="hideMoveTooltip()"
                  ontouchstart="startMoveHold(event, '${escapedName}')"
                  ontouchend="endMoveHoldInfo(event, '${escapedName}')"
                  ontouchcancel="cancelMoveHold()"
            >${catIcon} ${moveName}${dmgLabel}</span>`;
}

// Mobile long-press handling: tap = attack, hold 1.5s = show info
let _moveHoldTimer = null;
let _moveHoldTriggered = false;

function startMoveHold(event, moveName) {
    event.preventDefault();
    _moveHoldTriggered = false;
    _moveHoldTimer = setTimeout(() => {
        _moveHoldTriggered = true;
        showMoveModal(moveName);
        // Vibrate on long press if supported
        if (navigator.vibrate) navigator.vibrate(50);
    }, 1500);
}

function endMoveHold(event, moveName) {
    event.preventDefault();
    clearTimeout(_moveHoldTimer);
    if (!_moveHoldTriggered) {
        // Short tap = attack
        useMove(moveName);
    }
    _moveHoldTriggered = false;
}

function endMoveHoldInfo(event, moveName) {
    // For non-clickable moves (enemy moves), tap shows info
    event.preventDefault();
    clearTimeout(_moveHoldTimer);
    if (!_moveHoldTriggered) {
        showMoveModal(moveName);
    }
    _moveHoldTriggered = false;
}

function cancelMoveHold() {
    clearTimeout(_moveHoldTimer);
    _moveHoldTriggered = false;
}

function handleMoveTap(moveName) {
    // Desktop click handler (mouse only, touch is handled by touchstart/end)
    if (_moveHoldTriggered) return; // Ignore if long-press was triggered
    useMove(moveName);
}

function showMoveTooltip(event, moveName) {
    const m = MOVES_CACHE[moveName];
    if (!m) return;
    let tooltip = document.getElementById('move-tooltip');
    if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'move-tooltip';
        tooltip.className = 'move-tooltip';
        document.body.appendChild(tooltip);
    }
    tooltip.innerHTML = getMoveTooltip(moveName).replace(/\n/g, '<br>');
    tooltip.style.display = 'block';
    tooltip.style.left = (event.pageX + 10) + 'px';
    tooltip.style.top = (event.pageY - 10) + 'px';
}

function hideMoveTooltip() {
    const tooltip = document.getElementById('move-tooltip');
    if (tooltip) tooltip.style.display = 'none';
}

function showMoveModal(moveName) {
    const m = MOVES_CACHE[moveName];
    if (!m) return;
    hideMoveTooltip();
    let modal = document.getElementById('move-info-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'move-info-modal';
        modal.className = 'modal';
        modal.innerHTML = '<div class="modal-content"><button class="modal-close" onclick="this.parentElement.parentElement.classList.add(\'hidden\')">&times;</button><div id="move-info-content"></div></div>';
        document.body.appendChild(modal);
    }
    document.getElementById('move-info-content').innerHTML = getMoveTooltip(moveName).replace(/\n/g, '<br>');
    modal.classList.remove('hidden');
}

function _lockPlayerActions() {
    clearTurnCountdown();
    document.querySelectorAll('#battle-player-moves .selectable-move').forEach(btn => {
        btn.style.opacity = '0.5';
        btn.style.pointerEvents = 'none';
    });
    document.getElementById('btn-pass-turn')?.classList.add('hidden');
}

async function useMove(moveName) {
    if (window.currentTurn !== 'player') { alert('Não é seu turno!'); return; }
    _lockPlayerActions();

    const m = MOVES_CACHE[moveName] || {};
    const poke = window.currentBattleData?.playerPokemon;

    // If move has no baseDamage OR is known as a status move, process as status
    const PLAYER_STATUS_MOVES = ['harden', 'withdraw', 'iron defense', 'acid armor', 'barrier', 'cotton guard',
        'cosmic power', 'defend order', 'swords dance', 'bulk up', 'calm mind', 'dragon dance',
        'nasty plot', 'quiver dance', 'shell smash', 'work up', 'curse', 'stockpile',
        'amnesia', 'double team', 'minimize', 'growth', 'meditate', 'sharpen',
        'belly drum', 'coil', 'shift gear', 'autotomize', 'rock polish', 'agility',
        'light screen', 'reflect', 'safeguard', 'mist', 'aurora veil',
        'rest', 'recover', 'roost', 'synthesis', 'moonlight', 'soft-boiled', 'milk drink',
        'protect', 'detect', 'endure', 'spiky shield', 'baneful bunker',
        'toxic', 'will-o-wisp', 'thunder wave', 'hypnosis', 'sleep powder', 'stun spore',
        'confuse ray', 'swagger', 'supersonic', 'sweet kiss', 'sing', 'grass whistle',
        'scary face', 'string shot', 'cotton spore', 'growl', 'leer', 'tail whip', 'screech',
        'smokescreen', 'sand attack', 'flash', 'charm', 'fake tears', 'metal sound',
        'rain dance', 'sunny day', 'sandstorm', 'hail', 'attract', 'taunt', 'encore',
        'disable', 'torment', 'spite', 'wish', 'heal bell', 'aromatherapy',
        'venom drench', 'toxic spikes', 'spikes', 'stealth rock', 'sticky web'];

    // Moves imprevisíveis (Metronome/Copycat/Mirror Move/Assist/Me First/
    // Mimic/Sketch) viram um move de DANO aleatório — resolvidos no SERVIDOR
    // (_calc_player_attack), então seguem pelo caminho de ataque normal.
    const VARIABLE_DMG = ['metronome', 'mirror move', 'copycat', 'assist', 'me first', 'mimic', 'sketch'];
    const isVariable = VARIABLE_DMG.includes(moveName.toLowerCase());
    // v3: se TODOS os golpes estão em recarga, a ação PASSA ao servidor —
    // ele converte em RODADA DE FÔLEGO (turno passa, recargas −1)
    const _semOpcao = _allMovesOnCooldown(poke?.moves, window._playerCooldowns);

    if (!isVariable && (m.category === 'status' || !m.baseDamage || PLAYER_STATUS_MOVES.includes(moveName.toLowerCase()))) {
        // v3: cura instantânea também tem recarga — checa antes de processar
        const cdS = (window._playerCooldowns || {})[moveName.toLowerCase()] || 0;
        if (cdS > 0 && !_semOpcao) {
            _unlockPlayerActions();
            addBattleLog(`⏳ <strong>${moveName}</strong> em recarga (${cdS} rodada(s)) — escolha outro golpe.`);
            return;
        }
        if (cdS === 0) {
            await processStatusMove(moveName, poke, window.currentBattleData?.enemy);
            return;
        }
        // sem opção: cai no caminho de ataque — o servidor decide o fôlego
    }

    // v3: golpe em cooldown não pode ser escolhido (o servidor também valida)
    const cdLeft = (window._playerCooldowns || {})[moveName.toLowerCase()] || 0;
    if (cdLeft > 0 && !_semOpcao) {
        _unlockPlayerActions();
        addBattleLog(`⏳ <strong>${moveName}</strong> em cooldown (${cdLeft} rodada(s)) — escolha outro golpe.`);
        return;
    }

    // v3: o SERVIDOR rola o d100 (a rolagem local não é mais aceita) — o
    // resultado autoritativo volta no action_log do battle_update.
    try { playSound && playSound('dice'); } catch(e) {}

    clearTurnCountdown();
    _lockPlayerActions();

    socket.emit('battle_action', {
        action_by: 'player', action_type: 'attack', move_name: moveName,
        player_status_damage: window._playerPreTurnStatusDamage || 0
    });
}

function _unlockPlayerActions() {
    document.querySelectorAll('#battle-player-moves .selectable-move').forEach(btn => {
        btn.style.opacity = '';
        btn.style.pointerEvents = '';
    });
}

// v3: cooldowns do MEU Pokémon (espelho do servidor, alimentado pelo
// server_calc do battle_update) — {move_lower: rodadas restantes}
window._playerCooldowns = {};
window._playerMomentum = 0;
window._playerLastMove = null;

function _trackPlayerMoveUse(moveName, serverCooldown) {
    const ml = (moveName || '').toLowerCase();
    const cds = window._playerCooldowns;
    // 1 ação minha = 1 rodada: decrementa os outros cooldowns
    for (const k of Object.keys(cds)) {
        cds[k] -= 1;
        if (cds[k] <= 0) delete cds[k];
    }
    if (serverCooldown > 0) cds[ml] = serverCooldown;
    // momentum (espelho da regra do servidor: variou +1 máx 3; repetiu zera)
    if (window._playerLastMove === null || window._playerLastMove === ml) {
        window._playerMomentum = 0;
    } else {
        window._playerMomentum = Math.min(BattleMath.V3_MOMENTUM_MAX || 3, window._playerMomentum + 1);
    }
    window._playerLastMove = ml;
    _renderMomentumBadge();
    refreshBattleMoveButtons();
}

function _renderMomentumBadge() {
    const box = document.getElementById('battle-player-name-full')?.parentElement;
    if (!box) return;
    let b = document.getElementById('momentum-badge');
    if (!b) {
        b = document.createElement('span');
        b.id = 'momentum-badge';
        b.style.cssText = 'font-size:0.7rem;background:var(--accent);color:var(--dark,#222);padding:0.1rem 0.4rem;border-radius:8px;margin-left:0.4rem;font-weight:800;';
        box.appendChild(b);
    }
    const m = window._playerMomentum || 0;
    b.textContent = m > 0 ? `🔥 Momentum +${m}` : '';
    b.style.display = m > 0 ? '' : 'none';
}

function refreshBattleMoveButtons() {
    const el = document.getElementById('battle-player-moves');
    const poke = window.currentBattleData?.playerPokemon;
    if (!el || !poke) return;
    el.innerHTML = (poke.moves || []).map(m => renderMoveButton(m, true)).join('');
}

// v3: golpe recusado pelo servidor (cooldown) — turno NÃO foi consumido
socket.on('action_blocked', (d) => {
    addBattleLog(d.message || '⏳ Golpe em cooldown — escolha outro.');
    if (d.move_name && d.cooldown_left) {
        window._playerCooldowns[(d.move_name || '').toLowerCase()] = d.cooldown_left;
        refreshBattleMoveButtons();
    }
    _unlockPlayerActions();
});

// v3: golpe em cooldown na batalha em GRUPO — turno não consumido
socket.on('group_battle_error', (d) => {
    if (typeof showNotification === 'function') showNotification(d.message || '⏳ Golpe em cooldown.', 'error');
    else alert(d.message || 'Golpe em cooldown.');
});

// 💀 O selvagem derrotou o último Pokémon e AVANÇOU NO TREINADOR — para o
// alvo é um momento dramático (o Mestre conduz a cena e pode pedir um
// teste, que chega pelo fluxo normal de roll_request); a mesa toda vê.
// ═══ Sub-abas da Ficha do Treinador (Ficha / Perícias / Mochila) ═══
function playerSheetTab(name) {
    document.querySelectorAll('#trainer-subtabs .subtab').forEach(b =>
        b.classList.toggle('active', b.dataset.sub === name));
    ['ficha', 'pericias', 'mochila'].forEach(k => {
        const c = document.getElementById('sheet-' + k);
        if (!c) return;
        const on = k === name;
        c.classList.toggle('active', on);
        if (on && window.FX && FX.enabled() && window.gsap) {
            gsap.fromTo(c, { opacity: 0, x: 26 },
                           { opacity: 1, x: 0, duration: 0.28, ease: 'power2.out',
                             clearProps: 'transform,opacity' });
        }
    });
    try { localStorage.setItem('playerSheetTab', name); } catch (e) {}
}

document.addEventListener('DOMContentLoaded', () => {
    if (!document.getElementById('trainer-subtabs')) return;
    let saved = null;
    try { saved = localStorage.getItem('playerSheetTab'); } catch (e) {}
    if (saved && document.getElementById('sheet-' + saved)) playerSheetTab(saved);
});

// ═══ 🎯 TESTE DE CAPTURA FORA DE BATALHA (condição especial do Mestre) ═══
// O Mestre oferece um Pokémon capturável (dormindo, evento, filhote...);
// o jogador tem UMA bola para arremessar. O servidor resolve tudo.
function showCaptureTest(offer) {
    let ov = document.getElementById('capture-test-overlay');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'capture-test-overlay';
        ov.style.cssText = 'position:fixed;inset:0;z-index:9997;display:flex;align-items:center;justify-content:center;padding:1rem;background:rgba(6,10,20,0.92);';
        document.body.appendChild(ov);
    }
    ov.style.display = 'flex';
    const spr = offer.number ? getPokemonSpriteUrl(offer.number, offer.shiny) : '';
    ov.innerHTML = `
        <div id="capture-test-card" style="max-width:420px;width:100%;background:var(--card-bg,#151b2b);border:2px solid var(--accent,#ffcb05);border-radius:16px;padding:1rem 1.2rem;text-align:center;box-shadow:0 12px 40px rgba(0,0,0,0.6);">
            <div style="font-weight:800;font-size:1.05rem;">🎯 Chance de Captura!</div>
            ${offer.note ? `<div style="font-size:0.85rem;opacity:0.85;margin-top:0.3rem;">📜 ${escapeHtml(offer.note)}</div>` : ''}
            ${spr ? `<img src="${spr}" width="96" height="96" style="object-fit:contain;image-rendering:pixelated;margin-top:0.4rem;"${offer.shiny ? ' class="sprite-shiny"' : ''}>` : ''}
            <div style="font-weight:700;">${offer.shiny ? '✨ ' : ''}${offer.name} Nv.${offer.level}</div>
            <div style="font-size:0.8rem;opacity:0.8;margin-top:0.2rem;">CD de Captura: <strong>${offer.dc}</strong> · d20 + Afinidade + bônus da bola</div>
            <div class="form-group" style="margin-top:0.6rem;text-align:left;"><label>Pokébola</label>
                <select id="capture-test-ball">${pokeballOptionsHtml()}</select></div>
            <div style="display:flex;gap:0.5rem;margin-top:0.6rem;">
                <button class="btn btn-primary" style="flex:1;" onclick="throwCaptureTest()">🎯 Arremessar</button>
                <button class="btn btn-secondary" onclick="closeCaptureTest()">Agora não</button>
            </div>
            <div id="capture-test-log" style="margin-top:0.6rem;font-size:0.82rem;text-align:left;"></div>
        </div>`;
    if (window.FX && FX.sendOut) { try { FX.sendOut(ov.querySelector('img')); } catch (e) {} }
    try { playNotificationSound(); } catch (e) {}
}

function closeCaptureTest() {
    const ov = document.getElementById('capture-test-overlay');
    if (ov) ov.style.display = 'none';
}

async function throwCaptureTest() {
    const ball = document.getElementById('capture-test-ball')?.value || 'pokeball';
    const logEl = document.getElementById('capture-test-log');
    try {
        const r = await fetch('/player/capture-test', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ball_type: ball })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) {
            if (logEl) logEl.innerHTML = `<span style="color:#e53935;">❌ ${d.error || 'Falha no arremesso'}</span>`;
            return;
        }
        if (d.bag) window.bagItems = d.bag;
        if (logEl) logEl.innerHTML = (d.log || []).map(l => `<div>• ${l}</div>`).join('');
        const card = document.getElementById('capture-test-card');
        const img = card?.querySelector('img');
        if (d.result === 'caught') {
            try { FX.captureAbsorb && FX.captureAbsorb(img); FX.callout && FX.callout('CAPTURADO!', 'success', card); } catch (e) {}
            try { playSound('capture'); } catch (e) {}
            if (d.captured && d.destination === 'team') playerTeam = [...playerTeam, d.captured];
            try { if (typeof renderTeam === 'function') renderTeam(); } catch (e) {}
            setTimeout(closeCaptureTest, 3200);
        } else {
            try { FX.captureWobble && FX.captureWobble(img); FX.callout && FX.callout('QUEBROU...', 'muted', card); } catch (e) {}
            setTimeout(closeCaptureTest, 3200);
        }
        // some botões: a chance foi consumida
        card?.querySelectorAll('button').forEach(b => b.remove());
    } catch (e) {
        if (logEl) logEl.innerHTML = '<span style="color:#e53935;">❌ Erro de conexão.</span>';
    }
}

socket.on('capture_test_offer', (d) => {
    if (d && d.revoked) { closeCaptureTest(); showNotification('O Mestre recolheu a chance de captura.', 'info'); return; }
    showCaptureTest(d);
});

socket.on('capture_test_result', (d) => {
    // aviso para a mesa (o próprio jogador já viu o log no overlay)
    if (String(d.player_id) !== String(window.CURRENT_USER_ID)) {
        showNotification(d.message, d.caught ? 'success' : 'info');
    }
});

// ═══ 🕯️ ÚLTIMO SUSPIRO: o mestre concedeu — escolha quem dá a vida ═══
socket.on('last_breath_offer', (d) => {
    if (String(d.player_id) !== String(window.CURRENT_USER_ID)) {
        showNotification(d.message, 'info');
        return;
    }
    let ov = document.getElementById('last-breath-overlay');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'last-breath-overlay';
        ov.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem;background:rgba(6,8,16,0.95);';
        document.body.appendChild(ov);
    }
    ov.style.display = 'flex';
    const cards = (playerTeam || []).map((p, i) => ({
        number: p.number, is_shiny: p.is_shiny,
        name: p.nickname || p.name, level: p.level,
        hp: p.currentHp ?? 0, maxHp: p.maxHp || 20,
        cls: '', tag: '', onclick: `chooseLastBreath(${i})`,
    }));
    ov.innerHTML = `
        <div style="max-width:520px;width:100%;background:var(--card-bg,#151b2b);border:2px solid #ffcb05;border-radius:16px;padding:1rem 1.2rem;text-align:center;box-shadow:0 0 60px rgba(255,203,5,0.25);">
            <div style="font-weight:900;font-size:1.15rem;color:#ffcb05;">🕯️ ÚLTIMO SUSPIRO</div>
            <div style="font-size:0.9rem;opacity:0.92;margin-top:0.4rem;">
                Escolha <strong>UM</strong> de seus companheiros.
                Ele irá levantar-se <strong>UMA última vez</strong> —
                e te proteger com toda a sua vontade.
                <br><strong style="color:#e53935;">A despedida é para sempre.</strong></div>
            ${pokeCarouselHtml(cards)}
            <div id="last-breath-log" style="font-size:0.82rem;margin-top:0.4rem;"></div>
        </div>`;
    pokeCarouselFx(ov);
    try { playNotificationSound(); } catch (e) {}
});

async function chooseLastBreath(idx) {
    const logEl = document.getElementById('last-breath-log');
    const p = playerTeam[idx];
    if (!p) return;
    if (!confirm(`🕯️ ${p.nickname || p.name} se levantará uma última vez por você.\n` +
                 'Quando a luta acabar, ele partirá — para sempre.\n\nÉ ele quem você chama?')) return;
    try {
        const r = await fetch('/player/last-breath', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target_idx: idx, target_uid: p.uid })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) {
            if (logEl) logEl.innerHTML = `<span style="color:#e53935;">❌ ${d.error || 'Falha'}</span>`;
            return;
        }
        if (d.pokemon) playerTeam[idx] = d.pokemon;
        try { if (typeof renderTeam === 'function') renderTeam(); } catch (e) {}
        try { FX.callout && FX.callout('🕯️ ÚLTIMO SUSPIRO!', 'gold'); } catch (e) {}
        const o = document.getElementById('last-breath-overlay');
        if (o) o.style.display = 'none';
        setTimeout(() => location.reload(), 2200);   // ficha volta viva (sem ☠️)
    } catch (e) {
        if (logEl) logEl.innerHTML = '<span style="color:#e53935;">❌ Erro de conexão.</span>';
    }
}

socket.on('last_breath_chosen', (d) => showNotification(d.message, 'success'));

socket.on('last_breath_end', (d) => {
    showNotification(d.message, 'info');
    if (String(d.player_id) === String(window.CURRENT_USER_ID) && d.team) {
        playerTeam.length = 0;
        for (const p of d.team) playerTeam.push(p);
        try { if (typeof renderTeam === 'function') renderTeam(); } catch (e) {}
        try { FX.callout && FX.callout(`⚰️ ADEUS, ${(d.pokemon_name || '').toUpperCase()}...`, 'muted'); } catch (e) {}
    }
});

// 🎲 Dadão de mesa: toda rolagem de teste aparece gigante para todos
socket.on('dice_show', (d) => {
    try { if (window.FX && FX.diceRoll) FX.diceRoll(d); } catch (e) {}
});

// ⚡ Mestre destravou a batalha: se é a vez do selvagem, ele age AGORA
// (cobre o refresh no meio do turno do selvagem, que perdia o timer)
socket.on('force_wild_turn', () => {
    if (battleActive && window.currentTurn === 'wild') {
        try { addBattleLog('⚡ <em>O Mestre destravou a batalha — o selvagem age!</em>'); } catch (e) {}
        setTimeout(() => wildPokemonAutoAttack(true), 300);
    }
});

// ❤️ HP do treinador: dano da cena de avanço / teste de morte / revive
function _setTrainerHpUi(hp, maxHp, prevHp) {
    const bar = document.getElementById('trainer-hp-bar');
    const txt = document.getElementById('trainer-hp-text');
    if (txt) txt.textContent = `${hp}/${maxHp} HP`;
    if (!bar || !maxHp) return;
    const pct = Math.max(0, Math.min(100, hp / maxHp * 100));
    if (window.FX && FX.hpHit && typeof prevHp === 'number' && prevHp > hp) {
        FX.hpHit(bar, Math.max(0, prevHp / maxHp * 100), pct);
    } else bar.style.width = pct + '%';
}

socket.on('trainer_damage', (d) => {
    const mine = String(d.player_id) === String(window.CURRENT_USER_ID);
    if (mine) {
        _setTrainerHpUi(d.hp, d.max_hp, d.hp + d.damage);
        try {
            const box = document.getElementById('trainer-hp-box') || document.body;
            FX.damagePop && FX.damagePop(box, `-${d.damage}`, 'dmg');
            FX.callout && FX.callout(d.downed ? '💀 VOCÊ CAIU!' : '🩸 FERIDO!', 'danger');
        } catch (e) {}
        try { playSound(d.downed ? 'faint' : 'hit'); } catch (e) {}
        try { addBattleLog(d.message); } catch (e) {}
    }
    showNotification(d.message, 'error');
});

socket.on('death_test', (d) => {
    const mine = String(d.player_id) === String(window.CURRENT_USER_ID);
    if (mine) {
        try { FX.callout && FX.callout(d.survived ? '🛡️ SOBREVIVEU!' : '☠️ MORTO', d.survived ? 'success' : 'danger'); } catch (e) {}
        if (d.survived) _setTrainerHpUi(1, parseInt((document.getElementById('trainer-hp-text')?.textContent || '/1').split('/')[1]) || 1);
    }
    showNotification(d.message, d.survived ? 'success' : 'error');
    if (!d.survived && mine) setTimeout(() => location.reload(), 2500);   // ficha mostra ☠️
});

socket.on('trainer_revived', (d) => {
    showNotification(d.message, 'success');
    if (String(d.player_id) === String(window.CURRENT_USER_ID)) setTimeout(() => location.reload(), 1500);
});

socket.on('trainer_threatened', (d) => {
    const mine = String(d.player_id) === String(window.CURRENT_USER_ID);
    if (mine) {
        try { FX.callout && FX.callout('💀 PERIGO!', 'danger'); } catch (e) {}
        try { playSound('faint'); } catch (e) {}
        try {
            addBattleLog(`💀 <strong>${d.wild_name || 'O selvagem'}</strong> derrotou ` +
                `${d.pokemon_name || 'seu Pokémon'} e <strong>AVANÇOU EM VOCÊ!</strong> ` +
                `O Mestre vai conduzir a cena — prepare-se para reagir.`);
        } catch (e) {}
        showNotification(`💀 ${d.wild_name || 'O selvagem'} avançou em VOCÊ! O Mestre conduz a cena.`, 'error');
    } else {
        showNotification(d.message || `💀 Um selvagem avançou em ${d.player_name || 'um treinador'}!`, 'error');
    }
});

function rollDamageFromString(diceStr, pokeLevel) {
    if (!diceStr) return 0;
    const match = diceStr.match(/(\d+)d(\d+)/);
    if (!match) return 0;
    const count = parseInt(match[1]);
    const sides = parseInt(match[2]);
    let total = 0;
    for (let i = 0; i < count; i++) total += Math.floor(Math.random() * sides) + 1;
    return total;
}

function getScaledDice(baseDamage, level, higherLevelsText) {
    // Scale damage dice based on Pokemon level (1-100)
    if (!baseDamage) return '1d6';
    const match = baseDamage.match(/(\d+)d(\d+)/);
    if (!match) return baseDamage;
    const count = parseInt(match[1]);
    const sides = parseInt(match[2]);
    
    // If higherLevels text exists, parse trainer-level thresholds and multiply by 5
    if (higherLevelsText) {
        const lvMatches = [...higherLevelsText.matchAll(/(\d+d\d+)\s+no\s+n[ií]vel\s+(\d+)/gi)];
        let bestDice = baseDamage;
        for (const m of lvMatches) {
            const pokeLv = parseInt(m[2]) * 5; // trainer lv → pokemon lv
            if (level >= pokeLv) bestDice = m[1];
        }
        // Degraus do texto são esparsos (25/50/85): soma o bônus aditivo por
        // faixa para o dado crescer entre eles (espelha _get_scaled_dice).
        const bonusHl = level >= 70 ? 3 : level >= 40 ? 2 : level >= 15 ? 1 : 0;
        const bm = bestDice.match(/(\d+)d(\d+)/);
        if (bm) return `${parseInt(bm[1]) + bonusHl}d${bm[2]}`;
        return bestDice;
    }
    
    // Default scaling by pokemon level
    let multiplier = 1.0;
    if (level >= 80) multiplier = 3.0;
    else if (level >= 60) multiplier = 2.5;
    else if (level >= 40) multiplier = 2.0;
    else if (level >= 20) multiplier = 1.5;
    else if (level >= 10) multiplier = 1.25;

    // Bônus aditivo por faixa (deve casar com _dice_bonus_for_level no servidor)
    const bonus = level >= 70 ? 3 : level >= 40 ? 2 : level >= 15 ? 1 : 0;
    const newCount = Math.max(count, Math.ceil(count * multiplier)) + bonus;
    return `${newCount}d${sides}`;
}

function getStabForLevel(level) {
    if (level >= 81) return 6;
    if (level >= 61) return 5;
    if (level >= 41) return 4;
    if (level >= 26) return 3;
    if (level >= 11) return 2;
    return 1;
}

function getProficiencyForLevel(level) {
    if (level >= 91) return 10;
    if (level >= 81) return 9;
    if (level >= 71) return 8;
    if (level >= 61) return 7;
    if (level >= 51) return 6;
    if (level >= 41) return 5;
    if (level >= 31) return 4;
    if (level >= 17) return 3;
    return 2;
}

function passTurn() {
    if (window.currentTurn !== 'player') return;
    _lockPlayerActions();
    addBattleLog(`⏭️ Turno passado.`);
    socket.emit('battle_action', { action_by: 'player', action_type: 'pass', move_name: 'Passar', damage: 0, player_status_damage: window._playerPreTurnStatusDamage || 0, message: 'Passou o turno' });
}

// Captura 100% RESOLVIDA NO SERVIDOR (/player/capture): teste, regra dos 40%
// (afrouxada por sono/congelamento), bônus de status, consumo da bola e a
// montagem do Pokémon capturado (mesmos moves/atributos da batalha) — o
// cliente só dispara e renderiza o resultado.
let _capturing = false;
async function throwPokeball() {
    if (_capturing) return;
    const ballType = document.getElementById('pokeball-select')?.value || 'pokeball';

    // Turno: só se pode arremessar fora do turno se o selvagem estiver desmaiado
    const hpText = document.getElementById('battle-enemy-hp-text-full')?.textContent || '';
    const hpMatch = hpText.match(/(\d+)\/(\d+)/);
    const curHp = hpMatch ? parseInt(hpMatch[1]) : 999;
    const enemyFainted = curHp <= 0;
    if (!enemyFainted && window.currentTurn !== 'player') { alert('Não é seu turno!'); return; }

    _capturing = true;
    let r;
    try {
        const resp = await fetch('/player/capture', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ball_type: ballType, trapped: !!window._enemyTrapped })
        });
        r = await resp.json();
        if (!resp.ok || r.error) { alert('⚠️ ' + (r.error || 'Falha na captura')); return; }
    } catch (e) {
        alert('⚠️ Erro de conexão ao arremessar a Pokébola.'); return;
    } finally {
        _capturing = false;
    }

    // Bolsa: o servidor consumiu a bola — sincroniza o estado local
    if (Array.isArray(r.bag)) {
        window.bagItems = r.bag;
        if (typeof renderBag === 'function') try { renderBag(); } catch (e) {}
    }
    // Log e dado vindos do servidor (autoridade)
    (r.log || []).forEach(line => addBattleLog(line));
    try { playSound && playSound('dice'); } catch (e) {}
    if (r.dice && typeof animateDice === 'function') animateDice(r.dice.roll, 'd20');

    const _enemySprite = document.getElementById('battle-enemy-sprite');
    if (r.result === 'caught') {
        try { playSound && playSound('catch'); } catch (e) {}
        if (window.FX) FX.captureAbsorb(_enemySprite);   // treme e é absorvido
        if (r.captured && r.captured.number) registerPokedex(r.captured.number);
        showNotification(r.destination === 'pc'
            ? `📦 Time cheio — ${r.captured.name} foi guardado no PC!`
            : `🎉 ${r.captured.name} capturado e adicionado ao time!`, 'success');
        // O servidor já montou o time (capturado + HP do ativo). Recarrega dele.
        try {
            const t = await fetch('/player/team-data').then(x => x.json());
            if (Array.isArray(t)) {
                playerTeam = t; TRAINER_DATA.team = t;
                if (typeof refreshTeamDisplay === 'function') refreshTeamDisplay();
            }
        } catch (e) {}
        _finishCaptureUI();
        return;
    }

    // broke (quebrou por HP) ou failed (errou o teste)
    if (window.FX) FX.captureWobble(_enemySprite);   // a bola quebrou: só um tremor
    if (r.encounter_over) {
        try { playSound && playSound('run'); } catch (e) {}
        _finishCaptureUI();
    } else {
        // preso (trapping move) — a batalha segue, vez do selvagem
        window.currentTurn = 'wild';
        if (typeof updateTurnUI === 'function') updateTurnUI();
        setTimeout(() => { if (typeof wildPokemonAutoAttack === 'function') wildPokemonAutoAttack(); }, 1200);
    }
}

function _finishCaptureUI() {
    setTimeout(() => {
        hideElement('battle-area');
        showElement('no-battle-msg');
        currentEncounter = null;
        battleActive = false;
        window.wildPokemonStatus = null;
        window.playerPokemonStatus = null;
        window.wildFainted = false;
    }, 1800);
}

// Callout central (FX): momentos-chave viram um banner estilo VS na arena.
// Gancho no log = pega TODOS os caminhos (auto, manual, servidor) num só
// lugar; as strings são nossas (PT-BR do próprio app). Throttle anti-spam.
let _lastCalloutAt = 0;
function _maybeCallout(msg, hostEl) {
    if (!window.FX || !FX.callout) return;
    const now = Date.now();
    if (now - _lastCalloutAt < 700) return;
    const s = String(msg);
    let hit = null;
    if (/CAPTURADO/i.test(s))            hit = ['CAPTURADO!', 'success'];
    // /cr[ií]t/ cobre "Crítico!" E "🎯 CRIT fura defesa!" (log v3 do servidor
    // — code-review C9: só "crítico" deixava o callout morto no caminho auto)
    else if (/cr[ií]t/i.test(s))         hit = ['CRÍTICO!', 'gold'];
    else if (/super efetivo/i.test(s))   hit = ['SUPER EFETIVO!', 'danger'];
    else if (/n[ãa]o efetivo/i.test(s))  hit = ['POUCO EFETIVO', 'muted'];
    else if (/⛔ imune|é imune/i.test(s)) hit = ['IMUNE!', 'muted'];
    else if (/🎭 .*enviou/i.test(s))      hit = ['🎭 REFORÇO!', 'danger'];
    else if (/aura intensa/i.test(s))     hit = ['🔥 AURA INTENSA!', 'danger'];
    if (hit) { _lastCalloutAt = now; FX.callout(hit[0], hit[1], hostEl); }
}

function addBattleLog(msg) {
    const log = document.getElementById('battle-log-full');
    if (log) {
        log.innerHTML += `<p>${msg}</p>`;
        log.scrollTop = log.scrollHeight;
    }
    try { _maybeCallout(msg); } catch (e) {}
}

function fleeBattle() {
    hideElement('encounter-result');
    hideElement('battle-area');
    showElement('no-battle-msg');
    currentEncounter = null;
    battleActive = false;
    socket.emit('end_encounter', { result: 'fled' });
}

function endBattle(result) {
    const messages = {
        'caught': '🔴 Pokémon capturado!',
        'defeated': '💀 Pokémon selvagem derrotado!',
        'fled': '🏃 Você fugiu da batalha!',
        'fled_after_capture': '🏃 O Pokémon selvagem escapou da Pokébola e fugiu!',
        'fainted': '😵 Seu Pokémon desmaiou!'
    };
    addBattleLog(`<strong>${messages[result] || result}</strong>`);

    // Sound feedback on battle end
    if (result === 'caught') playSound('catch');
    else if (result === 'fled' || result === 'fled_after_capture') playSound('run');
    else if (result === 'defeated') playSound('levelup');

    // Persist HP and status to team before clearing battle state
    const _activePoke = window.currentBattleData?.playerPokemon;
    let _savePromise = Promise.resolve();
    if (_activePoke) {
        const _tIdx = playerTeam.findIndex(p =>
            (p.nickname || p.name) === (_activePoke.nickname || _activePoke.name) && p.level === _activePoke.level
        );
        if (_tIdx >= 0) {
            playerTeam[_tIdx].currentHp = Math.max(0, _activePoke.currentHp || 0);
            playerTeam[_tIdx].status = window.playerPokemonStatus || null;
        }
        _savePromise = Promise.resolve(saveTeam());
    }

    window.wildFainted = false;
    window._postFaintShown = false;
    document.getElementById('post-faint-panel')?.classList.add('hidden');
    window.wildPokemonStatus = null;
    window.playerPokemonStatus = null;
    window._wildIsActing = false;
    window._processingPlayerStatus = false;
    window._playerFaintLogged = false;
    window._permadeathTriggered = false;
    const _endData = { result };
    if (result === 'defeated' && window.currentBattleData?.playerPokemon) {
        _endData.active_pokemon_name = window.currentBattleData.playerPokemon.nickname || window.currentBattleData.playerPokemon.name;
    }
    // O save do HP precisa chegar ANTES do end_encounter: o servidor aplica
    // XP/level-up/evolução (battle_rewards) lendo o time do banco, e um save
    // atrasado sobrescreveria a recompensa.
    _savePromise.finally(() => socket.emit('end_encounter', _endData));

    // XP/level-up/evolução da vitória são 100% do SERVIDOR (battle_rewards).
    window._masterBallCapture = false;
    if (result !== 'caught') window._healBallCapture = false;

    // If caught, add to team
    if (result === 'caught' && currentEncounter) {
        const pokemon = currentEncounter.pokemon;
        const trainerLevel = TRAINER_DATA.level || 1;
        let pokeLevel = currentEncounter.level;
        if (pokeLevel < trainerLevel - 2) pokeLevel = Math.max(1, trainerLevel - 2);
        // Primeiro Pokémon do treinador começa no mínimo nível 5
        if (playerTeam.length === 0 && pokeLevel < 5) pokeLevel = 5;

        // Register in pokedex
        registerPokedex(pokemon.number);

        if (playerTeam.length < 6) {
            if (confirm(`Adicionar ${pokemon.name} Nv.${pokeLevel} ao time?`)) {
                const capturedHp = window._healBallCapture ? pokemon.hp : Math.max(1, currentEncounter._capturedHp || Math.floor(pokemon.hp * 0.3));
                window._healBallCapture = false;
                playerTeam.push({
                    name: pokemon.name, nickname: '', number: pokemon.number,
                    types: pokemon.types, level: pokeLevel,
                    maxHp: pokemon.hp, currentHp: capturedHp,
                    stats: pokemon.stats, moves: pokemon.startingMoves || [],
                    ability: pokemon.ability ? pokemon.ability.name : '',
                    speed: pokemon.speed, heldItem: '', notes: '',
                    // Shiny é PERMANENTE: a flag persiste no save e o bônus de
                    // +35% nos atributos base é reaplicado em todo recálculo
                    is_shiny: !!(currentEncounter.is_shiny || pokemon.is_shiny),
                    // nasce no sistema v2 (stats do encontro já são reais)
                    sv: 2, training: {}, defense_mode: 1
                });
                saveTeam();
                refreshTeamDisplay();
            }
        } else {
            // Time cheio: o capturado vai pro PC (antes ele sumia no limbo!)
            const capturedHp = window._healBallCapture
                ? pokemon.hp
                : Math.max(1, currentEncounter._capturedHp || Math.floor(pokemon.hp * 0.3));
            window._healBallCapture = false;
            fetch('/player/pc/capture', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pokemon: {
                    name: pokemon.name, number: pokemon.number, level: pokeLevel,
                    moves: pokemon.startingMoves || [], currentHp: capturedHp,
                    is_shiny: !!(currentEncounter.is_shiny || pokemon.is_shiny),
                }})
            }).then(r => r.json()).then(r => {
                if (r.ok) showNotification(`📦 Time cheio — ${pokemon.name} foi guardado no PC! (${r.pc_size} no PC)`, 'success');
                else showNotification('⚠️ ' + (r.error || 'Falha ao guardar no PC'), 'error');
            }).catch(() => showNotification('⚠️ Erro de conexão ao guardar no PC.', 'error'));
        }
    }

    // Also register seen pokemon in pokedex
    if (currentEncounter && result !== 'caught') {
        registerPokedex(currentEncounter.pokemon.number);
    }

    setTimeout(() => {
        hideElement('battle-area');
        showElement('no-battle-msg');
        currentEncounter = null;
        battleActive = false;
    }, 2000);
}

// ============================================
// MORTE PERMANENTE
// ============================================
window._permadeathTriggered = false;
window._playerFaintLogged = false;

async function triggerPermanentDeath() {
    const battleData  = window.currentBattleData;
    const deadPokemon = battleData?.playerPokemon;
    if (!deadPokemon) return;

    const name = deadPokemon.nickname || deadPokemon.name || 'Seu Pokémon';

    addBattleLog(`💀💔 <strong>${name} atingiu -30 HP e morreu permanentemente!</strong>`);
    addBattleLog(`😢 ${name} foi apagado do seu time para sempre.`);

    // Remove from team
    const idxToRemove = playerTeam.findIndex(p =>
        (p.nickname || p.name) === (deadPokemon.nickname || deadPokemon.name) &&
        p.level === deadPokemon.level
    );
    if (idxToRemove >= 0) {
        playerTeam.splice(idxToRemove, 1);
        await saveTeam();
        refreshTeamDisplay();
    }

    // Wait a beat then end battle
    setTimeout(() => {
        alert(`💀 ${name} morreu permanentemente e foi removido do seu time.`);
        endBattle('fainted');
    }, 2000);
}

// ============================================
// POKEDEX REGISTRATION
// ============================================
async function registerBattlePokedex() {
    const pokemon = window.currentBattleData?.enemy || currentEncounter?.pokemon;
    if (!pokemon) return;
    const result = await registerPokedex(pokemon.number);
    const msg = result?.already_registered ? `✓ ${pokemon.name} já estava na Pokédex` : `✓ ${pokemon.name} registrado! +10 XP`;
    addBattleLog(`📖 ${msg}`);
}

async function registerEncounterPokedex() {
    const pokemon = currentEncounter?.pokemon;
    if (!pokemon) return;
    const result = await registerPokedex(pokemon.number);
    const feedback = document.getElementById('pokedex-register-feedback');
    if (feedback) {
        feedback.textContent = result?.already_registered ? '✓ Já registrado' : `✓ ${pokemon.name} registrado! +10 XP`;
        feedback.style.display = 'inline';
        setTimeout(() => { feedback.style.display = 'none'; }, 3000);
    }
}

async function registerPokedex(pokemonNumber) {
    const response = await fetch('/player/pokedex/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pokemon_number: pokemonNumber })
    });
    const result = await response.json();
    if (result.success && !result.already_registered) {
        const counter = document.getElementById('pokedex-count');
        if (counter) counter.textContent = result.total_seen;
        if (!TRAINER_DATA.pokedex_seen) TRAINER_DATA.pokedex_seen = [];
        if (!TRAINER_DATA.pokedex_seen.includes(pokemonNumber)) TRAINER_DATA.pokedex_seen.push(pokemonNumber);
    }
    return result;
}

// Full Pokédex — all pokemon loaded locally, filter by search
let _allPokedexPokemon = [];

async function loadFullPokedex() {
    if (_allPokedexPokemon.length > 0) { renderPlayerPokedex(); return; }
    try {
        const res = await fetch('/api/pokemon/all');
        _allPokedexPokemon = await res.json();
        renderPlayerPokedex();
    } catch(e) { console.error('loadFullPokedex', e); }
}

function renderPlayerPokedex() {
    const search = (document.getElementById('player-pokedex-search')?.value || '').toLowerCase();
    const seen = TRAINER_DATA.pokedex_seen || [];
    const grid = document.getElementById('player-pokedex-results');
    if (!grid) return;

    let list = _allPokedexPokemon;
    if (search) {
        list = list.filter(p =>
            p.name.toLowerCase().includes(search) ||
            String(p.number).includes(search)
        );
    }

    grid.innerHTML = list.map(p => {
        const isSeen = seen.includes(p.number);
        const numStr = '#' + String(p.number).padStart(3, '0');
        if (isSeen) {
            return `<div class="pokedex-card pokedex-seen" onclick="showPokedexDetail(${p.number})" style="cursor:pointer;">
                <div class="pokedex-card-header">
                    <span class="pokedex-number">${numStr}</span>
                    <span class="seen-badge">✓</span>
                </div>
                <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${p.number}.png"
                     style="width:56px;height:56px;object-fit:contain;" alt="${p.name}">
                <h4 style="margin:0.2rem 0 0;font-size:0.85rem;">${p.name}</h4>
                <div class="type-badges" style="margin-top:0.2rem;">${formatTypes(p.types)}</div>
            </div>`;
        } else {
            return `<div class="pokedex-card pokedex-locked" style="cursor:default;opacity:0.5;filter:grayscale(1);">
                <div class="pokedex-card-header">
                    <span class="pokedex-number">${numStr}</span>
                </div>
                <div style="width:56px;height:56px;background:var(--border);border-radius:50%;margin:0 auto;display:flex;align-items:center;justify-content:center;font-size:1.5rem;">?</div>
                <h4 style="margin:0.2rem 0 0;font-size:0.85rem;color:var(--muted)">???</h4>
            </div>`;
        }
    }).join('');
}

async function searchPlayerPokedex() {
    renderPlayerPokedex();
}

async function showPokedexDetail(number) {
    const res = await fetch(`/api/pokemon/${number}`);
    const p = await res.json();
    if (p.error) return;
    // Use existing master-style detail modal or create inline
    const grid = document.getElementById('player-pokedex-results');
    const existing = document.getElementById('player-poke-detail');
    if (existing) existing.remove();
    const modal = document.createElement('div');
    modal.id = 'player-poke-detail';
    modal.className = 'modal';
    modal.innerHTML = `<div class="modal-content modal-lg">
        <button class="modal-close" onclick="this.closest('.modal').remove()">&times;</button>
        <div style="display:flex;gap:1.5rem;flex-wrap:wrap;align-items:flex-start;">
            <div style="text-align:center;">
                <img src="${getPokemonSpriteUrl(p.number)}" style="width:96px;height:96px;object-fit:contain;">
                <div class="type-badges" style="margin-top:0.5rem;">${formatTypes(p.types||[])}</div>
            </div>
            <div style="flex:1;min-width:200px;">
                <h3 style="margin:0 0 0.25rem;">#${String(p.number).padStart(3,'0')} ${p.name}</h3>
                <p style="color:var(--muted);font-size:0.85rem;margin:0 0 0.5rem;">${p.description||''}</p>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.25rem;font-size:0.85rem;margin-bottom:0.5rem;">
                    <span>HP: <strong>${p.hp||'—'}</strong></span>
                    <span>Speed: <strong>${p.base_stats?.SPE ?? p.stats?.SPE ?? '—'}</strong></span>
                    <span>Vel: <strong>${p.speed||'—'}</strong></span>
                    <span>SR: <strong>${p.sr||'—'}</strong></span>
                </div>
                ${p.ability ? `<p style="font-size:0.85rem;"><strong>Habilidade:</strong> ${p.ability.name} — ${p.ability.description}</p>` : ''}
                ${(p.vulnerabilities||[]).length ? `<p style="font-size:0.8rem;color:#f44336"><strong>Vulnerável:</strong> ${p.vulnerabilities.join(', ')}</p>` : ''}
                ${(p.resistances||[]).length ? `<p style="font-size:0.8rem;color:#4caf50"><strong>Resistente:</strong> ${p.resistances.join(', ')}</p>` : ''}
                ${p.evolutionInfo ? `<p style="font-size:0.8rem;color:var(--muted)">${p.evolutionInfo}</p>` : ''}
            </div>
        </div>
    </div>`;
    document.body.appendChild(modal);
}

async function registerAndShow(number) {
    await registerPokedex(number);
    if (!TRAINER_DATA.pokedex_seen) TRAINER_DATA.pokedex_seen = [];
    if (!TRAINER_DATA.pokedex_seen.includes(number)) TRAINER_DATA.pokedex_seen.push(number);
    renderPlayerPokedex();
}

document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('[data-tab="pokedex"]')?.addEventListener('click', loadFullPokedex);
    // initialize route filter to kanto on page load
    const firstTab = document.querySelector('.region-tab');
    if (firstTab) filterRouteRegion('kanto', firstTab);
});

// ============================================
// TEAM MANAGEMENT
// ============================================
// ============================================
// MOVE DROPDOWNS (learnset da espécie, estilo pokemondb)
// ============================================
let _learnsetCache = {};   // number -> learnset

async function _fetchLearnset(speciesName) {
    if (!speciesName) return null;
    try {
        const resp = await fetch(`/api/pokemon?search=${encodeURIComponent(speciesName.toLowerCase())}`);
        const results = await resp.json();
        if (!results.length) return null;
        const number = results[0].number;
        if (_learnsetCache[number]) return _learnsetCache[number];
        const lresp = await fetch(`/api/pokemon/${number}/learnset`);
        const learnset = await lresp.json();
        if (learnset.error) return null;
        _learnsetCache[number] = learnset;
        return learnset;
    } catch(e) { return null; }
}

function _buildMoveOptions(learnset, pokeLevel, selected) {
    // Monta o HTML de <option>/<optgroup> de um select de move
    const mkOpts = (moves, disableAbove) => moves.map(m => {
        const disabled = disableAbove !== undefined && disableAbove;
        return `<option value="${m}" ${selected === m ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${m}</option>`;
    }).join('');

    let html = `<option value="">— Nenhum —</option>`;
    if (learnset.starting?.length) {
        html += `<optgroup label="⭐ Iniciais">${mkOpts(learnset.starting)}</optgroup>`;
    }
    const levels = Object.keys(learnset.level || {}).map(Number).sort((a, b) => a - b);
    for (const lv of levels) {
        const above = lv > pokeLevel;
        html += `<optgroup label="📈 Nível ${lv}${above ? ' (acima do nível!)' : ''}">` +
                mkOpts(learnset.level[lv], above) + `</optgroup>`;
    }
    if (learnset.tm?.length) {
        html += `<optgroup label="💿 TM">${mkOpts(learnset.tm)}</optgroup>`;
    }
    if (learnset.egg?.length) {
        html += `<optgroup label="🥚 Ovo">${mkOpts(learnset.egg)}</optgroup>`;
    }
    return html;
}

async function loadMoveDropdowns(speciesName, pokeLevel, selectedMoves) {
    const hint = document.getElementById('poke-moves-hint');
    const selects = [1, 2, 3, 4].map(i => document.getElementById(`poke-move-${i}`));
    if (selects.some(s => !s)) return;

    const learnset = await _fetchLearnset(speciesName);
    if (!learnset || !learnset.all?.length) {
        // Espécie desconhecida: mantém os moves atuais como opções livres
        selects.forEach((sel, i) => {
            const cur = (selectedMoves || [])[i] || '';
            sel.innerHTML = `<option value="">— Nenhum —</option>` +
                (cur ? `<option value="${cur}" selected>${cur}</option>` : '');
        });
        if (hint) hint.textContent = 'Espécie não encontrada no banco — moves atuais mantidos.';
        return;
    }

    selects.forEach((sel, i) => {
        const cur = (selectedMoves || [])[i] || '';
        let html = _buildMoveOptions(learnset, pokeLevel || 1, cur);
        // Move atual fora do learnset (ex.: move herdado/customizado): mantém como opção
        if (cur && !learnset.all.includes(cur)) {
            html += `<optgroup label="✍️ Atual"><option value="${cur}" selected>${cur}</option></optgroup>`;
        }
        sel.innerHTML = html;
    });
    if (hint) hint.textContent = `${learnset.all.length} moves disponíveis para ${learnset.name}.`;
}

// ============================================
// ABILITY DROPDOWNS (habilidades da espécie)
// ============================================
function _setAbilitySelect(selId, options, current, emptyLabel) {
    const sel = document.getElementById(selId);
    if (!sel) return;
    let html = `<option value="">${emptyLabel}</option>`;
    let found = !current;
    for (const a of options) {
        if (!a?.name) continue;
        const isSel = a.name === current;
        if (isSel) found = true;
        const desc = (a.description || '').replace(/"/g, '&quot;');
        html += `<option value="${a.name}" data-desc="${desc}" ${isSel ? 'selected' : ''}>${a.name}</option>`;
    }
    // Valor atual fora da lista (customizado pelo mestre): mantém como opção
    if (!found && current) html += `<option value="${current}" selected>✍️ ${current}</option>`;
    sel.innerHTML = html;
}

function _updateAbilityHint() {
    const hint = document.getElementById('poke-ability-hint');
    if (!hint) return;
    const descs = window._abilityDescriptions || {};
    const parts = [];
    for (const id of ['poke-ability', 'poke-hidden-ability']) {
        const opt = document.getElementById(id)?.selectedOptions?.[0];
        if (!opt?.value) continue;
        // fallback: catálogo completo de habilidades quando a espécie não traz desc
        const desc = opt.dataset?.desc || descs[opt.value.trim().toLowerCase()] || '';
        if (desc) parts.push(`<strong>${opt.value}:</strong> ${desc}`);
    }
    hint.innerHTML = parts.join('<br>');
}

// carrega o catálogo de descrições de habilidades uma vez
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const d = await (await fetch('/api/abilities')).json();
        window._abilityDescriptions = d.descriptions || {};
        _updateAbilityHint();
    } catch (e) {}
});

async function loadAbilityDropdowns(speciesName, currentAbility, currentHidden) {
    const learnset = await _fetchLearnset(speciesName);
    const abilities = learnset?.abilities || [];
    const hidden = learnset?.hidden_ability ? [learnset.hidden_ability] : [];
    _setAbilitySelect('poke-ability', abilities, currentAbility || '', '— Selecionar —');
    _setAbilitySelect('poke-hidden-ability', hidden, currentHidden || '', '— Nenhuma —');
    _updateAbilityHint();
}

function clearAbilityDropdowns() {
    _setAbilitySelect('poke-ability', [], '', '— Selecionar —');
    _setAbilitySelect('poke-hidden-ability', [], '', '— Nenhuma —');
    const hint = document.getElementById('poke-ability-hint');
    if (hint) hint.innerHTML = '';
}

document.addEventListener('DOMContentLoaded', () => {
    ['poke-ability', 'poke-hidden-ability'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', _updateAbilityHint);
    });
});

function getSelectedMoves() {
    const moves = [1, 2, 3, 4]
        .map(i => document.getElementById(`poke-move-${i}`)?.value || '')
        .filter(m => m);
    return [...new Set(moves)];
}

function clearMoveDropdowns() {
    [1, 2, 3, 4].forEach(i => {
        const sel = document.getElementById(`poke-move-${i}`);
        if (sel) sel.innerHTML = `<option value="">— Move ${i} —</option>`;
    });
    const hint = document.getElementById('poke-moves-hint');
    if (hint) hint.textContent = 'Selecione a espécie para carregar os moves disponíveis (iniciais, por nível, TM e ovo).';
}

// Recarrega opções quando o nível muda (desbloqueia/bloqueia moves por nível)
document.addEventListener('DOMContentLoaded', () => {
    const lvInput = document.getElementById('poke-level');
    if (lvInput) lvInput.addEventListener('change', () => {
        const species = document.getElementById('poke-species')?.value;
        if (species) loadMoveDropdowns(species, parseInt(lvInput.value) || 1, getSelectedMoves());
    });
});

function addPokemon(slot) {
    document.getElementById('poke-slot').value = slot;
    clearPokemonForm();
    // Primeiro Pokémon do treinador começa nível 5
    if (playerTeam.length === 0) {
        const lvInput = document.getElementById('poke-level');
        if (lvInput) lvInput.value = 5;
    }
    showElement('pokemon-edit-modal');
}

function editPokemon(slot) {
    const pokemon = playerTeam[slot];
    if (!pokemon) return;
    document.getElementById('poke-slot').value = slot;
    document.getElementById('poke-nickname').value = pokemon.nickname || '';
    document.getElementById('poke-species').value = pokemon.name || '';
    document.getElementById('poke-level').value = pokemon.level || 1;
    document.getElementById('poke-current-hp').value = pokemon.currentHp || 0;
    document.getElementById('poke-max-hp').value = pokemon.maxHp || 0;
    document.getElementById('poke-speed').value = pokemon.speed || '';
    renderStatBars(pokemon);
    if (pokemon.stats) {
        const s = pokemon.stats;
        document.getElementById('poke-str').value = s.ATK || s.STR || 10;
        document.getElementById('poke-dex').value = s.DEF || s.DEX || 10;
        document.getElementById('poke-con').value = s.SPA || s.CON || 10;
        document.getElementById('poke-int').value = s.SPD || s.INT || 10;
        document.getElementById('poke-wis').value = s.SPE || s.WIS || 10;
        document.getElementById('poke-cha').value = s.HP  || s.CHA || 10;
    }
    loadMoveDropdowns(pokemon.name, pokemon.level || 1, pokemon.moves || []);
    loadAbilityDropdowns(pokemon.name, pokemon.ability || '', pokemon.hiddenAbility || '');
    document.getElementById('poke-held-item').value = pokemon.heldItem || '';
    document.getElementById('poke-nature').value = pokemon.nature || '';
    document.getElementById('poke-vulnerabilities').value = (pokemon.vulnerabilities || []).join(', ');
    document.getElementById('poke-resistances').value = (pokemon.resistances || []).join(', ');
    document.getElementById('poke-notes').value = pokemon.notes || '';
    
    // Pontos de Status (Custom EVs) — breakdown + distribuição por stat
    window._editingPokeSlot = slot;
    renderPokeStatPoints(pokemon);
    
    // Show XP bar
    const totalXp = pokemon.totalXp || 0;
    const level = pokemon.level || 1;
    const xpForCurrent = Math.pow(level, 3);
    const xpForNext = Math.pow(level + 1, 3);
    const xpInLevel = totalXp - xpForCurrent;
    const xpNeeded = xpForNext - xpForCurrent;
    const pct = level >= 100 ? 100 : Math.min(100, Math.max(0, (xpInLevel / xpNeeded) * 100));
    document.getElementById('poke-xp-bar').style.width = `${pct}%`;
    document.getElementById('poke-xp-text').textContent = level >= 100 ? 'MAX' : `${totalXp} / ${xpForNext} XP (próx. nível)`;
    
    // Store current editing slot for stat distribution
    window._editingPokeSlot = slot;
    
    showElement('pokemon-edit-modal');
}

function clearPokemonForm() {
    ['poke-nickname','poke-species','poke-speed',
     'poke-held-item','poke-vulnerabilities',
     'poke-resistances','poke-notes'].forEach(id => document.getElementById(id).value = '');
    clearAbilityDropdowns();
    ['poke-level'].forEach(id => document.getElementById(id).value = 1);
    ['poke-current-hp','poke-max-hp'].forEach(id => document.getElementById(id).value = 0);
    ['poke-str','poke-dex','poke-con','poke-int','poke-wis','poke-cha'].forEach(id => document.getElementById(id).value = 10);
    const bars = document.getElementById('poke-stat-bars');
    if (bars) bars.innerHTML = '';
    clearMoveDropdowns();
    document.getElementById('poke-nature').value = '';
}

async function savePokemon() {
    const slot = parseInt(document.getElementById('poke-slot').value);
    
    // Preserve existing XP/stat data if editing
    const existingPoke = (slot < playerTeam.length) ? playerTeam[slot] : {};
    
    const pokemon = {
        name: document.getElementById('poke-species').value,
        nickname: document.getElementById('poke-nickname').value,
        level: parseInt(document.getElementById('poke-level').value),
        currentHp: parseInt(document.getElementById('poke-current-hp').value),
        maxHp: parseInt(document.getElementById('poke-max-hp').value),
        speed: document.getElementById('poke-speed').value,
        stats: {
            ATK: parseInt(document.getElementById('poke-str').value),
            DEF: parseInt(document.getElementById('poke-dex').value),
            SPA: parseInt(document.getElementById('poke-con').value),
            SPD: parseInt(document.getElementById('poke-int').value),
            SPE: parseInt(document.getElementById('poke-wis').value),
            HP:  parseInt(document.getElementById('poke-cha').value)
        },
        moves: getSelectedMoves(),
        ability: document.getElementById('poke-ability').value,
        hiddenAbility: document.getElementById('poke-hidden-ability').value,
        heldItem: document.getElementById('poke-held-item').value,
        nature: document.getElementById('poke-nature').value,
        vulnerabilities: document.getElementById('poke-vulnerabilities').value.split(',').map(m => m.trim()).filter(m => m),
        resistances: document.getElementById('poke-resistances').value.split(',').map(m => m.trim()).filter(m => m),
        notes: document.getElementById('poke-notes').value,
        types: [],
        // Preserve XP/Level data
        xp: existingPoke.xp || 0,
        totalXp: existingPoke.totalXp || 0,
        xpToNext: existingPoke.xpToNext || 0,
        statPointsAvailable: existingPoke.statPointsAvailable || 0,
        baseHp: existingPoke.baseHp || 0,
        // sistema v2: preserva treino/postura/flag de versão da instância
        training: existingPoke.training || {},
        defense_mode: existingPoke.defense_mode || 1,
        is_shiny: existingPoke.is_shiny || false,
        // estágio de evolução manda no orçamento de Custom EVs — sem ele o
        // painel recalcula como estágio final (1/1) e mostra pontos-fantasma.
        // O servidor recarimba pela espécie, mas preservamos aqui também.
        evolutionStage: existingPoke.evolutionStage || '',
        evolutionInfo: existingPoke.evolutionInfo || '',
        sv: 2
    };
    // Auto-fill from API — get level-scaled + nature-adjusted stats
    try {
        const response = await fetch(`/api/pokemon?search=${encodeURIComponent(pokemon.name.toLowerCase())}`);
        const results = await response.json();
        if (results.length > 0) {
            const r = results[0];
            pokemon.types = r.types;
            pokemon.number = r.number;
            if (!pokemon.baseHp) pokemon.baseHp = r.hp;

            // Fetch scaled stats with nature applied
            try {
                const scaledRes = await fetch('/api/pokemon/stats', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ number: r.number, level: pokemon.level, nature: pokemon.nature || '', is_shiny: !!pokemon.is_shiny, training: pokemon.training || {} })
                });
                const scaled = await scaledRes.json();
                if (!scaled.error) {
                    pokemon.maxHp     = scaled.maxHp || scaled.hp || r.hp;
                    pokemon.currentHp = pokemon.currentHp || pokemon.maxHp;
                    // Overwrite stats with nature-scaled values (ATK/DEF/SPA/SPD/SPE)
                    pokemon.stats = Object.assign(pokemon.stats || {}, scaled.stats || {});
                    pokemon.proficiency = scaled.proficiency;
                    pokemon.stab        = scaled.stab;
                    // Store nature effect for display
                    pokemon.natureBoost = scaled.nature_boost || null;
                    pokemon.natureLower = scaled.nature_lower || null;
                }
            } catch(e2) {
                // Fallback: mantém os valores calculados no cliente (BattleMath)
                if (!pokemon.maxHp || pokemon.maxHp === 0) {
                    pokemon.maxHp = BattleMath.hpAtLevel(r.base_stats?.HP || 50, pokemon.level || 1);
                    pokemon.currentHp = pokemon.maxHp;
                }
            }
        }
    } catch(e) {}
    if (slot < playerTeam.length) playerTeam[slot] = pokemon;
    else playerTeam.push(pokemon);
    await saveTeam();
    closePokemonModal();
    refreshTeamDisplay();
}

function closePokemonModal() { hideElement('pokemon-edit-modal'); }

// ============================================
// BATTLE VFX & SOUNDS
// ============================================
let _audioCtx = null;
function getAudioCtx() {
    if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    return _audioCtx;
}

function playSound(type) {
    try {
        const ctx = getAudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        const now = ctx.currentTime;

        if (type === 'hit') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(220, now);
            osc.frequency.exponentialRampToValueAtTime(110, now + 0.12);
            gain.gain.setValueAtTime(0.18, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
            osc.start(now); osc.stop(now + 0.15);
        } else if (type === 'faint') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(300, now);
            osc.frequency.exponentialRampToValueAtTime(60, now + 0.6);
            gain.gain.setValueAtTime(0.15, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
            osc.start(now); osc.stop(now + 0.65);
        } else if (type === 'catch') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(440, now);
            osc.frequency.setValueAtTime(550, now + 0.12);
            osc.frequency.setValueAtTime(660, now + 0.25);
            gain.gain.setValueAtTime(0.15, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
            osc.start(now); osc.stop(now + 0.4);
        } else if (type === 'levelup') {
            osc.type = 'sine';
            [392, 494, 587, 784].forEach((f, i) => osc.frequency.setValueAtTime(f, now + i * 0.1));
            gain.gain.setValueAtTime(0.15, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
            osc.start(now); osc.stop(now + 0.5);
        } else if (type === 'run') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(600, now);
            osc.frequency.exponentialRampToValueAtTime(200, now + 0.25);
            gain.gain.setValueAtTime(0.12, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
            osc.start(now); osc.stop(now + 0.28);
        } else if (type === 'status') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(180, now);
            osc.frequency.setValueAtTime(160, now + 0.15);
            gain.gain.setValueAtTime(0.1, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
            osc.start(now); osc.stop(now + 0.3);
        }
    } catch(e) { /* audio not available */ }
}

// ── Battle panel switcher (menu / moves / extra) ──────────────
function showBattlePanel(panel) {
    const menu  = document.getElementById('poke-main-menu');
    const moves = document.getElementById('poke-moves-panel');
    const extra = document.getElementById('poke-extra-panel');
    const toggle = document.getElementById('poke-extras-toggle');
    if (!menu) return;
    menu.classList.add('hidden');
    if (moves) moves.classList.add('hidden');
    if (extra) extra.classList.add('hidden');
    if (panel === 'menu')  { menu.classList.remove('hidden'); }
    if (panel === 'moves') { if (moves) moves.classList.remove('hidden'); }
    if (panel === 'extra') { if (extra) extra.classList.remove('hidden'); }
    if (toggle) toggle.style.display = panel === 'extra' ? 'none' : '';
}

// ── Stat stage badges (buffs/debuffs acumulados) ──────────────
// stages: {ATK,DEF,SPA,SPD,SPE,AC,attack_roll}. Pula zeros; verde +, vermelho -.
function renderStageBadges(stages) {
    if (!stages) return '';
    const label = { ATK: 'ATK', DEF: 'DEF', SPA: 'SPA', SPD: 'SPD', SPE: 'SPE',
                    AC: 'CA', attack_roll: 'Acerto' };
    return Object.entries(stages)
        .filter(([k, v]) => v && label[k])
        .map(([k, v]) => {
            const col = v > 0 ? '#4caf50' : '#e53935';
            return `<span style="display:inline-block;font-size:0.6rem;font-weight:700;padding:1px 5px;margin:1px;border-radius:6px;color:#fff;background:${col};">${label[k]} ${v > 0 ? '+' : ''}${v}</span>`;
        }).join('');
}

function updateWildStageBadges(wildStages, playerStages) {
    let el = document.getElementById('wild-stage-badges');
    if (!el) {
        const box = document.querySelector('.enemy-hpbox') || document.getElementById('battle-enemy-hp-text-full')?.parentElement;
        if (box) { el = document.createElement('div'); el.id = 'wild-stage-badges'; el.style.marginTop = '2px'; box.appendChild(el); }
    }
    if (el) el.innerHTML = renderStageBadges(wildStages);
    let pel = document.getElementById('player-stage-badges');
    if (!pel) {
        const pbox = document.querySelector('.player-hpbox') || document.getElementById('battle-player-hp-text-full')?.parentElement;
        if (pbox) { pel = document.createElement('div'); pel.id = 'player-stage-badges'; pel.style.marginTop = '2px'; pbox.appendChild(pel); }
    }
    if (pel) pel.innerHTML = renderStageBadges(playerStages);
}

// ── Painel pós-derrota: capturar (dropdown de bola) ou finalizar (só XP) ──
function showPostFaintPanel() {
    showBattlePanel('extra');   // revela os controles existentes (não fica atrás do ⚙️)
    refreshPokeballSelect();
    let panel = document.getElementById('post-faint-panel');
    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'post-faint-panel';
        panel.style.cssText = 'margin:0.5rem;padding:0.6rem 0.8rem;border:2px solid var(--accent,#f8b800);border-radius:8px;background:var(--card-bg,#f8f8e8);text-align:center;';
        const bottom = document.querySelector('.poke-bottom-panel');
        if (bottom && bottom.parentElement) bottom.parentElement.insertBefore(panel, bottom);
    }
    panel.classList.remove('hidden');
    panel.innerHTML = `
        <div style="font-weight:800;margin-bottom:0.4rem;">🎯 Selvagem derrotado!</div>
        <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;justify-content:center;">
            <label style="font-size:0.85rem;">Pokébola:</label>
            <select id="post-faint-ball" style="min-width:150px;"></select>
            <button class="btn btn-primary btn-sm" onclick="throwPokeballFrom('post-faint-ball')">🎯 Capturar</button>
            <button class="btn btn-secondary btn-sm" onclick="endBattle('defeated')">🏁 Finalizar batalha (só XP)</button>
        </div>`;
    // popula o dropdown do painel a partir da bolsa
    const sel = document.getElementById('post-faint-ball');
    if (sel) sel.innerHTML = pokeballOptionsHtml();
}

// Opções de bola com nome + bônus + quantidade da bolsa (desabilita qtd 0)
function pokeballOptionsHtml() {
    // nomes em forma normalizada (sem acento/espaço) — espelha o servidor
    // (_norm_ball_name): bolsas reais têm "Poke Ball", "Superball", "Pokébolas"...
    const balls = [
        { key: 'pokeball', names: ['pokebola', 'pokeball'], label: 'Pokébola', bonus: '+0' },
        { key: 'greatball', names: ['superbola', 'superball', 'greatball', 'bolasuper'], label: 'Super Bola', bonus: '+2' },
        { key: 'ultraball', names: ['ultrabola', 'ultraball', 'bolaultra'], label: 'Ultra Bola', bonus: '+4' },
        { key: 'netball', names: ['netbola', 'netball'], label: 'Net Bola', bonus: '+3 Bug/Água' },
        { key: 'healball', names: ['curabola', 'healball', 'bolacura'], label: 'Cura Bola', bonus: 'cura' },
        { key: 'masterball', names: ['masterball', 'bolamaster'], label: 'Master Ball', bonus: 'garantida' },
    ];
    const bag = window.bagItems || [];
    const _norm = (s) => (s || '').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '');
    // plural legado ("Pokébolas") também casa
    const qtyOf = (names) => {
        const it = bag.find(b => {
            const n = _norm(b.name);
            return names.includes(n) || (n.endsWith('s') && names.includes(n.slice(0, -1)));
        });
        return it ? (it.qty || 0) : 0;
    };
    return balls.map(b => {
        const q = qtyOf(b.names);
        return `<option value="${b.key}" ${q <= 0 ? 'disabled' : ''}>${b.label} (${b.bonus}) ×${q}</option>`;
    }).join('');
}

function refreshPokeballSelect() {
    const sel = document.getElementById('pokeball-select');
    if (sel) { const v = sel.value; sel.innerHTML = pokeballOptionsHtml(); if (v) sel.value = v; }
}

// throwPokeball lê de #pokeball-select; permite disparar a partir de outro select
function throwPokeballFrom(selectId) {
    const src = document.getElementById(selectId);
    const main = document.getElementById('pokeball-select');
    if (src && main) main.value = src.value;
    throwPokeball();
}

// ── Battle transition animation ───────────────────────────────
function playBattleTransition() {
    return new Promise(resolve => {
        const el = document.getElementById('battle-transition');
        if (!el) { resolve(); return; }
        el.classList.remove('hidden', 'phase-spin', 'phase-flash', 'phase-poke');

        // Phase 1 — spinning lines (200ms)
        setTimeout(() => el.classList.add('phase-spin'), 10);
        // Phase 2 — white flash (400ms)
        setTimeout(() => {
            el.classList.remove('phase-spin');
            el.classList.add('phase-flash');
        }, 220);
        // Phase 3 — pokeball (600ms)
        setTimeout(() => {
            el.classList.remove('phase-flash');
            el.classList.add('phase-poke');
        }, 440);
        // Done — hide overlay
        setTimeout(() => {
            el.classList.remove('phase-poke');
            el.classList.add('hidden');
            resolve();
        }, 900);
    });
}

function battleSpriteEnter(spriteId, side) {
    const el = document.getElementById(spriteId);
    if (!el) return;
    if (window.FX) FX.resetSprite(el);   // limpa transform/opacity de captura/faint anterior
    el.classList.remove('enter-left', 'enter-right', 'hit-flash', 'faint-anim');
    void el.offsetWidth; // reflow
    el.classList.add(side === 'enemy' ? 'enter-left' : 'enter-right');
    el.addEventListener('animationend', () => el.classList.remove('enter-left', 'enter-right'), { once: true });
}

function battleSpriteHit(spriteId) {
    const el = document.getElementById(spriteId);
    if (!el) return;
    el.classList.remove('hit-flash');
    void el.offsetWidth;
    el.classList.add('hit-flash');
    el.addEventListener('animationend', () => el.classList.remove('hit-flash'), { once: true });
}

function battleSpriteFaint(spriteId) {
    const el = document.getElementById(spriteId);
    if (!el) return;
    el.classList.add('faint-anim');
}

function hpBarShake(barContainerEl) {
    if (!barContainerEl) return;
    barContainerEl.classList.remove('hp-shake');
    void barContainerEl.offsetWidth;
    barContainerEl.classList.add('hp-shake');
    barContainerEl.addEventListener('animationend', () => barContainerEl.classList.remove('hp-shake'), { once: true });
}

function setHpBar(barId, current, max, prevCurrent) {
    const el = document.getElementById(barId);
    if (!el) return;
    // Bar shows 0% when negative (dead), but HP text shows the real negative number
    const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
    // dreno suave (GSAP) — degrada para width instantâneo se o FX não existir.
    // Com prevCurrent (dano levado agora): flash + rastro vermelho do HP perdido.
    if (window.FX && FX.hpHit && typeof prevCurrent === 'number' && prevCurrent > current && max > 0) {
        const fromPct = Math.max(0, Math.min(100, (prevCurrent / max) * 100));
        FX.hpHit(el, fromPct, pct);
    } else if (window.FX) FX.tweenWidth(el, pct);
    else el.style.width = pct + '%';
    el.classList.remove('hp-mid', 'hp-low');
    if (current <= -30) el.classList.add('hp-low'); // permadeath zone — pulse red
    else if (current <= 0) el.classList.add('hp-low');
    else if (pct <= 20) el.classList.add('hp-low');
    else if (pct <= 50) el.classList.add('hp-mid');
}

async function saveTeam() {
    await fetch('/player/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ team: playerTeam })
    });
}

async function pokemonCenter() {
    const btn = document.getElementById('pokemon-center-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Curando...'; }
    try {
        const res = await fetch('/player/pokemon-center', { method: 'POST' });
        if (!res.ok) { throw new Error(`HTTP ${res.status}: ${await res.text()}`); }
        const data = await res.json();
        if (data.ok) {
            playerTeam = data.team;
            refreshTeamDisplay();
            const msg = document.getElementById('pokemon-center-msg');
            if (msg) { msg.textContent = '✅ Todos os seus Pokémon foram curados!'; msg.style.color = 'var(--green)'; }
        }
    } catch(e) {
        console.error('Pokemon Center error:', e);
        const msg = document.getElementById('pokemon-center-msg');
        if (msg) { msg.textContent = `❌ Erro: ${e.message}`; msg.style.color = 'var(--red)'; }
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🏥 Curar Equipe'; }
    }
}

async function requestTransfer() {
    const input = document.getElementById('transfer-invite-input');
    const msg   = document.getElementById('transfer-msg');
    const code  = (input?.value || '').trim().toUpperCase();
    if (!code) { if (msg) msg.textContent = '⚠️ Digite o código da mesa.'; return; }
    if (msg) { msg.textContent = 'Enviando solicitação...'; msg.style.color = 'var(--text-muted)'; }
    try {
        const res  = await fetch('/player/request-transfer', {
            method: 'POST',
            headers: {'Content-Type':'application/json'},
            body: JSON.stringify({ invite_code: code })
        });
        const data = await res.json();
        if (data.ok) {
            msg.textContent = `✅ ${data.message}`;
            msg.style.color = 'var(--success)';
            input.value = '';
        } else {
            msg.textContent = `❌ ${data.error || 'Erro'}`;
            msg.style.color = 'var(--danger)';
        }
    } catch(e) {
        if (msg) { msg.textContent = '❌ Erro de conexão.'; msg.style.color = 'var(--danger)'; }
    }
}

// Map changed by master
socket.on('map_changed', data => {
    const img = document.getElementById('player-map-img');
    const title = document.getElementById('player-map-title');
    if (img)   img.src = `/static/maps/${data.map_file}`;
    if (title) title.textContent = `🗺️ ${data.map_name}`;
});

// Transfer result from master
socket.on('transfer_result', data => {
    const msg = document.getElementById('transfer-msg');
    if (data.approved) {
        const note = data.keep_progress ? '(seu progresso foi mantido)' : '(você começará do zero)';
        const text = `✅ Transferência aprovada ${note}! Fazendo logout em 3s...`;
        if (msg) { msg.textContent = text; msg.style.color = 'var(--success)'; }
        showNotification(text, 'success');
        setTimeout(() => { window.location.href = '/logout'; }, 3000);
    } else {
        if (msg) { msg.textContent = '❌ ' + (data.message || 'Transferência recusada.'); msg.style.color = 'var(--danger)'; }
        showNotification(data.message || 'Transferência recusada.', 'error');
    }
});

const NATURE_MODIFIERS_JS = {
    'Adamant':{'ATK':1.1,'SPA':0.9},'Modest':{'SPA':1.1,'ATK':0.9},
    'Jolly':{'SPE':1.1,'SPA':0.9},'Timid':{'SPE':1.1,'ATK':0.9},
    'Bold':{'DEF':1.1,'ATK':0.9},'Impish':{'DEF':1.1,'SPA':0.9},
    'Calm':{'SPD':1.1,'ATK':0.9},'Careful':{'SPD':1.1,'SPA':0.9},
    'Brave':{'ATK':1.1,'SPE':0.9},'Quiet':{'SPA':1.1,'SPE':0.9},
    'Relaxed':{'DEF':1.1,'SPE':0.9},'Sassy':{'SPD':1.1,'SPE':0.9},
    'Lonely':{'ATK':1.1,'DEF':0.9},'Naughty':{'ATK':1.1,'SPD':0.9},
    'Mild':{'SPA':1.1,'DEF':0.9},'Rash':{'SPA':1.1,'SPD':0.9},
    'Lax':{'DEF':1.1,'SPD':0.9},'Gentle':{'SPD':1.1,'DEF':0.9},
    'Hasty':{'SPE':1.1,'DEF':0.9},'Naive':{'SPE':1.1,'SPD':0.9},
};

function getNatureLabel(poke) {
    const nature = poke.nature || '';
    if (!nature) return '';
    const mods = NATURE_MODIFIERS_JS[nature];
    if (!mods) return `<small style="color:var(--muted);">🌿 ${nature}</small>`;
    const boost = Object.entries(mods).find(([,v]) => v > 1);
    const lower = Object.entries(mods).find(([,v]) => v < 1);
    const boostStr = boost ? `<span style="color:#4caf50;">+${boost[0]}</span>` : '';
    const lowerStr = lower ? `<span style="color:#f44336;">-${lower[0]}</span>` : '';
    return `<small style="color:var(--muted);">🌿 ${nature} ${boostStr}${boostStr&&lowerStr?' / ':''}${lowerStr}</small>`;
}

function getLevelEvoIndicator(poke, idx) {
    const info = poke.evolutionInfo || '';
    if (!info) return '';
    // Espelho de parse_level_evolution (servidor): pula ramos condicionais
    // ('with the help of' = pedra; 'loyalty' = ex-amizade → pedra);
    // nível do banco (5e) × 5 = nível canon do Pokémon.
    const rx = /evolve into ([A-Za-z0-9\-\.'\s]+?) at (?:trainer )?level (\d+)/gi;
    let match;
    while ((match = rx.exec(info)) !== null) {
        const tail = info.slice(rx.lastIndex).split(/\.|,? or /)[0].toLowerCase();
        if (tail.includes('with the help') || tail.includes('loyalty')) continue;
        const evoInto = match[1].trim();
        const evoLevel = parseInt(match[2]) * 5;
        if ((poke.level || 1) < evoLevel) return '';
        return `<button class="btn btn-sm" style="background:var(--accent);color:#fff;animation:pvp-blink 1s infinite;" onclick="triggerLevelEvolve(${idx})" title="Pronto para evoluir!">⬆️ Evoluir → ${evoInto}!</button>`;
    }
    return '';
}

async function triggerLevelEvolve(idx) {
    try {
        const res = await fetch('/player/level-evolve', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({slot: idx})
        });
        const data = await res.json();
        if (data.error) { alert(data.error); return; }
        if (data.evolved) {
            playerTeam[idx] = data.pokemon;
            refreshTeamDisplay();
            alert(`✨ ${data.old_name} evoluiu para ${data.pokemon.name}!`);
        } else {
            alert(data.message || 'Não foi possível evoluir agora.');
        }
    } catch(e) { alert('Erro ao evoluir: ' + e.message); }
}

const TYPE_COLORS = {
    normal:'#a8a878',fire:'#f08030',water:'#6890f0',grass:'#78c850',electric:'#f8d030',
    ice:'#98d8d8',fighting:'#c03028',poison:'#a040a0',ground:'#e0c068',flying:'#a890f0',
    psychic:'#f85888',bug:'#a8b820',rock:'#b8a038',ghost:'#705898',dragon:'#7038f8',
    dark:'#705848',steel:'#b8b8d0',fairy:'#ee99ac'
};

// Sprites shiny locais (1ª geração). Estes números não têm sprite shiny no
// pacote — caem no sprite normal como fallback.
const SHINY_SPRITE_MISSING = new Set([132, 144, 145, 146, 150, 151]);

function getPokemonSpriteUrl(poke, isShiny) {
    const num = typeof poke === 'number' ? poke : (poke?.number || 0);
    if (!num) return '';
    const shiny = (isShiny !== undefined && isShiny !== null)
        ? isShiny : (typeof poke === 'object' && (poke?.is_shiny || poke?.isShiny));
    const padded = String(num).padStart(3, '0');
    if (shiny && num <= 151 && !SHINY_SPRITE_MISSING.has(num)) {
        return `/static/sprites/shiny/${padded}.gif`;
    }
    const ext = num <= 649 ? 'gif' : 'png';
    return `/static/sprites/${padded}.${ext}`;
}

function getStatusIcon(condition) {
    const icons = { queimado:'🔥', envenenado:'🟣', badly_poisoned:'🟣', paralisado:'⚡', dormindo:'💤', congelado:'🧊', confuso:'💫' };
    return icons[condition] || '❓';
}

function hpBarClass(current, max) {
    const pct = max > 0 ? (current / max) * 100 : 0;
    if (pct <= 20) return 'hp-low';
    if (pct <= 50) return 'hp-mid';
    return '';
}

function refreshTeamDisplay() {
    const grid = document.getElementById('team-grid');
    grid.innerHTML = '';
    for (let i = 0; i < 6; i++) {
        const slot = document.createElement('div');
        slot.className = 'team-slot';
        if (i < playerTeam.length && playerTeam[i]) {
            const poke = playerTeam[i];
            const totalXp   = poke.totalXp || 0;
            const xpForNext = Math.pow((poke.level || 1) + 1, 3);
            const xpForCur  = Math.pow(poke.level || 1, 3);
            const xpPct     = poke.level >= 100 ? 100 : Math.min(100, ((totalXp - xpForCur) / (xpForNext - xpForCur)) * 100);
            const hasPoints = (poke.statPointsAvailable || 0) > 0;
            const type1     = (poke.types?.[0] || '').toLowerCase();
            const type2     = (poke.types?.[1] || '').toLowerCase();
            const col1      = TYPE_COLORS[type1] || '#3b4cca';
            const col2      = TYPE_COLORS[type2] || col1;
            const hpPct     = poke.maxHp > 0 ? Math.max(0, Math.min(100, (poke.currentHp / poke.maxHp) * 100)) : 0;
            const hpClass   = hpBarClass(poke.currentHp, poke.maxHp);
            const spriteUrl = getPokemonSpriteUrl(poke);
            const isShiny   = poke.is_shiny || poke.isShiny || false;
            const isFainted = (poke.currentHp || 0) <= 0;
            const statusCond = poke.status?.condition || null;
            const statusIcon = statusCond ? getStatusIcon(statusCond) : '';

            // HP bar fill color based on percentage
            const hpFill = hpPct <= 20 ? '#e63946' : hpPct <= 50 ? '#f5a623' : col1;

            slot.innerHTML = `
                <div class="pkcard ${isFainted ? 'pkcard--fainted' : ''} ${isShiny ? 'pkcard--shiny' : ''}"
                     style="--c1:${col1};--c2:${col2};--hp-fill:${hpFill}">

                    <!-- Glowing top stripe -->
                    <div class="pkcard__stripe"></div>

                    <!-- Shiny sparkle overlay -->
                    ${isShiny ? '<div class="pkcard__shiny-overlay"></div>' : ''}

                    <!-- Sprite area -->
                    <div class="pkcard__sprite-wrap">
                        ${spriteUrl
                            ? `<img src="${spriteUrl}" class="pkcard__sprite ${isShiny ? 'pkcard__sprite--shiny' : ''}" onerror="this.style.display='none'" loading="lazy">`
                            : `<div class="pkcard__no-sprite">?</div>`}
                        ${isFainted ? '<div class="pkcard__faint-overlay">😵</div>' : ''}
                        ${statusCond ? `<div class="pkcard__status-float">${statusIcon}</div>` : ''}
                    </div>

                    <!-- Info -->
                    <div class="pkcard__info">
                        <div class="pkcard__nameline">
                            <span class="pkcard__name">${poke.nickname || poke.name}</span>
                            <span class="pkcard__level">Nv.${poke.level}</span>
                        </div>
                        <div class="type-badges pkcard__types">${formatTypes(poke.types || [])}</div>

                        <!-- HP bar -->
                        <div class="pkcard__hp-row">
                            <span class="pkcard__hp-label">HP</span>
                            <div class="pkcard__hp-track">
                                <div class="pkcard__hp-fill ${hpClass}" style="width:${hpPct}%"></div>
                            </div>
                            <span class="pkcard__hp-num">${poke.currentHp}/${poke.maxHp}</span>
                        </div>

                        <!-- XP bar -->
                        <div class="pkcard__xp-track">
                            <div class="pkcard__xp-fill" style="width:${xpPct}%"></div>
                        </div>
                        <div class="pkcard__xp-label">${poke.level >= 100 ? '✨ MAX' : `XP ${totalXp}/${xpForNext}`}</div>

                        <!-- Extras: AC, nature, stat points, evo -->
                        <div class="pkcard__meta">
                            <span>SPE ${poke.stats?.SPE ?? '?'}</span>
                            ${getNatureLabel(poke)}
                            ${hasPoints ? `<span style="color:var(--accent);">⬆️ ${poke.statPointsAvailable}pts</span>` : ''}
                        </div>
                        ${getLevelEvoIndicator(poke, i)}
                    </div>

                    <!-- Hover reveal: actions -->
                    <div class="pkcard__actions">
                        <button class="pkcard__btn" onclick="editPokemon(${i})">✏️ Editar</button>
                        <button class="pkcard__btn" onclick="openUseStoneModal(${i})" title="Pedra de evolução">💎</button>
                        <button class="pkcard__btn pkcard__btn--danger" onclick="removePokemon(${i})">✕</button>
                    </div>
                </div>`;
        } else {
            slot.innerHTML = `
                <div class="pkcard pkcard--empty" onclick="addPokemon(${i})">
                    <span class="pkcard__add-icon">＋</span>
                    <span class="pkcard__add-label">Adicionar Pokémon</span>
                </div>`;
        }
        grid.appendChild(slot);
    }
}

async function removePokemon(slot) {
    if (confirm('Remover este Pokémon do time?')) {
        playerTeam.splice(slot, 1);
        await saveTeam();
        refreshTeamDisplay();
    }
}

// Species autocomplete
let searchTimeout = null;
document.getElementById('poke-species').addEventListener('input', function() {
    clearTimeout(searchTimeout);
    const query = this.value.trim();
    if (query.length < 2) { document.getElementById('poke-species-results').innerHTML = ''; return; }
    searchTimeout = setTimeout(async () => {
        const response = await fetch(`/api/pokemon?search=${encodeURIComponent(query)}`);
        const results = await response.json();
        document.getElementById('poke-species-results').innerHTML = results.slice(0, 8).map(p => `
            <div class="autocomplete-item" onclick='selectSpecies(${JSON.stringify(p).replace(/'/g, "&#39;")})'>
                #${p.number} ${p.name} (${p.types.join('/')})
            </div>
        `).join('');
    }, 300);
});

function selectSpecies(pokemon) {
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    set('poke-species', pokemon.name);
    const results = document.getElementById('poke-species-results');
    if (results) results.innerHTML = '';
    // Sistema v2: stats DERIVADOS dos base stats reais (pokemondb) no nível
    const curLevel = parseInt(document.getElementById('poke-level')?.value) || 1;
    const base = pokemon.base_stats || {};
    const v2 = {};
    if (Object.keys(base).length) {
        ['ATK', 'DEF', 'SPA', 'SPD', 'SPE', 'HP'].forEach(k => {
            v2[k] = BattleMath.statAtLevel(base[k] || 50, curLevel);
        });
        set('poke-str', v2.ATK); set('poke-dex', v2.DEF);
        set('poke-con', v2.SPA); set('poke-int', v2.SPD);
        set('poke-wis', v2.SPE); set('poke-cha', v2.HP);
        const hp = BattleMath.hpAtLevel(base.HP || 50, curLevel);
        set('poke-max-hp', hp);
        set('poke-current-hp', hp);
        renderStatBars({ name: pokemon.name, level: curLevel, stats: v2,
                         maxHp: hp, training: {} });
    }
    set('poke-speed', pokemon.speed || '');
    loadMoveDropdowns(pokemon.name, curLevel, pokemon.startingMoves || []);
    loadAbilityDropdowns(pokemon.name, pokemon.ability?.name || '', pokemon.hiddenAbility?.name || '');
    if (pokemon.vulnerabilities) set('poke-vulnerabilities', pokemon.vulnerabilities.join(', '));
    if (pokemon.resistances)     set('poke-resistances', pokemon.resistances.join(', '));
}

// ============================================
// TRAINER DATA SAVE
// ============================================
async function saveBag() {
    try {
        await fetch('/player/trainer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bag: window.bagItems || [] })
        });
        renderBagGrid();
    } catch(e) {}
}

async function saveTrainerData() {
    // Os 6 atributos NÃO vão aqui: são salvos pelo point-buy (saveAttrPointBuy)
    // com validação própria (base 10, teto 16, 20 pontos). Mandá-los junto faria
    // esta rota falhar quando o mestre tivesse concedido bônus acima de 16.
    const data = {
        name: document.getElementById('trainer-name-input').value,
        skill_profs: TRAINER_DATA.skill_profs || [],
        hp_max: parseInt(document.getElementById('trainer-hp-max').value) || 8,
        hp_current: parseInt(document.getElementById('trainer-hp-current').value) || 8,
        race: document.getElementById('trainer-race').value,
        background: document.getElementById('trainer-background').value,
        specializations: document.getElementById('trainer-specializations').value,
        proficiencies: document.getElementById('trainer-proficiencies').value,
        pokeslots: parseInt(document.getElementById('trainer-pokeslots').value) || 3,
        money: parseInt(document.getElementById('trainer-money').value) || 0,
        bag: window.bagItems || [],
        notes: document.getElementById('trainer-notes').value,
        visited_routes: TRAINER_DATA.visited_routes || []
    };
    await fetch('/player/trainer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });
    alert('✅ Ficha salva com sucesso!');
}

// Attribute modifier calculator
// Barras de base stats estilo pokemondb (cor por faixa) + treino
function statBarColor(v) {
    if (v < 60) return '#f34444';
    if (v < 90) return '#ff7f0f';
    if (v < 110) return '#ffdd57';
    if (v < 130) return '#a0e515';
    return '#23cd5e';
}

const SHINY_MULT_UI = 1.35;   // espelho de pokemon_scaling.SHINY_MULT

async function renderStatBars(pokemon) {
    const box = document.getElementById('poke-stat-bars');
    if (!box || !pokemon?.name) { if (box) box.innerHTML = ''; return; }
    try {
        const resp = await fetch(`/api/pokemon?search=${encodeURIComponent(pokemon.name.toLowerCase())}`);
        const results = await resp.json();
        const base = results?.[0]?.base_stats;
        if (!base) { box.innerHTML = ''; return; }
        const labels = { HP: 'HP', ATK: 'Attack', DEF: 'Defense', SPA: 'Sp. Atk', SPD: 'Sp. Def', SPE: 'Speed' };
        const tr = pokemon.training || {};
        const shiny = !!pokemon.is_shiny;
        const level = pokemon.level || 1;
        const badge = shiny
            ? `<span style="background:linear-gradient(90deg,#ffd700,#ff8c00);color:#222;font-weight:bold;
                 padding:0.1rem 0.5rem;border-radius:10px;font-size:0.72rem;margin-left:0.4rem;">✨ SHINY +35%</span>`
            : '';
        box.innerHTML = `<div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:0.25rem;">
            Base stats da espécie (pokemondb) — total no Nv.${level} inclui natureza${Object.values(tr).some(v => v) ? ' e treino' : ''}${badge}</div>` +
            ['HP', 'ATK', 'DEF', 'SPA', 'SPD', 'SPE'].map(k => {
                const bNormal = base[k] || 0;
                const b = shiny ? Math.round(bNormal * SHINY_MULT_UI) : bNormal;
                const total = k === 'HP' ? (pokemon.maxHp || '?') : (pokemon.stats?.[k] ?? '?');
                // comparação com a versão NORMAL no mesmo nível/treino
                const normalTotal = k === 'HP'
                    ? BattleMath.hpAtLevel(bNormal, level) + (tr.HP || 0)
                    : BattleMath.statAtLevel(bNormal, level, tr[k] || 0);
                const pct = Math.min(100, (b / 180) * 100);
                const trained = tr[k] ? ` <span style="color:var(--accent);">+${tr[k]}🏋️</span>` : '';
                const baseCol = shiny
                    ? `<strong>${b}</strong> <small style="opacity:0.65;">(${bNormal})</small>`
                    : `<strong>${b}</strong>`;
                const totalCol = shiny
                    ? `<strong>${total}</strong> <small style="opacity:0.65;">(Normal: ${normalTotal} | +35% ✨)</small>`
                    : `<strong>${total}</strong>${trained}`;
                return `<div style="display:flex;align-items:center;gap:0.5rem;margin:2px 0;font-size:0.8rem;">
                    <span style="width:52px;color:var(--text-muted);">${labels[k]}</span>
                    <span style="min-width:30px;text-align:right;font-weight:bold;white-space:nowrap;">${baseCol}</span>
                    <div style="flex:1;background:var(--darker);border-radius:3px;height:10px;overflow:hidden;">
                        <div style="width:${pct}%;height:100%;background:${statBarColor(b)};"></div>
                    </div>
                    <span style="min-width:70px;font-size:0.75rem;color:var(--text-muted);white-space:nowrap;">Nv: ${totalCol}${shiny && tr[k] ? trained : ''}</span>
                </div>`;
            }).join('');
    } catch (e) { box.innerHTML = ''; }
}

// ============================================
// CAMINHO DO TREINADOR (4 caminhos, marcos nos níveis 3/6/10)
// ============================================
async function renderTrainerPath() {
    const box = document.getElementById('trainer-path-panel');
    if (!box) return;
    let st;
    try {
        st = await (await fetch('/player/path')).json();
    } catch (e) { return; }
    window._pathState = st;

    if (!st.unlocked) {
        box.innerHTML = `<p style="color:var(--text-muted);font-size:0.85rem;">
            🔒 O Caminho do Treinador é desbloqueado no <strong>Nível 2</strong>.</p>`;
        return;
    }
    // ainda sem caminho: mostra os 4 para escolher (permanente)
    if (!st.path) {
        box.innerHTML = `<p style="font-size:0.85rem;color:var(--text-muted);margin-bottom:0.5rem;">
            Escolha <strong>um</strong> Caminho — a decisão é <strong>permanente</strong> (só o Mestre pode mudar).</p>`
            + `<div class="path-grid">` + Object.entries(st.paths_catalog).map(([id, p]) => `
            <button type="button" class="path-card" onclick="choosePath('${id}')">
                <div class="path-emoji">${p.emoji}</div>
                <div class="path-name">${p.name}</div>
                <div class="path-motto">"${p.motto}"</div>
                <div class="path-desc">${p.desc}</div>
            </button>`).join('') + `</div>`;
        return;
    }
    // caminho escolhido: cabeçalho + marcos
    const cat = st.paths_catalog[st.path];
    let html = `<div class="path-header">
        <span class="path-emoji-lg">${cat.emoji}</span>
        <div><div class="path-name">Caminho do ${cat.name}</div>
        <div class="path-motto">"${cat.motto}"</div></div></div>`;

    st.milestones.forEach(ms => {
        const chosenId = ms.chosen;
        const chosen = chosenId ? ms.options.find(o => o.id === chosenId) : null;
        html += `<div class="path-milestone ${ms.unlocked ? '' : 'locked'}">
            <div class="path-ms-title">Nível ${ms.level} ${ms.unlocked ? '' : '🔒'}${chosen ? ' ✓' : ''}</div>`;
        if (chosen) {
            html += `<div class="path-talent"><strong>${chosen.name}</strong><br>
                <small>${chosen.desc}</small></div>`;
        } else if (ms.unlocked) {
            html += `<div class="path-options">` + ms.options.map(o => `
                <button type="button" class="path-option" onclick="choosePathAbility(${ms.level},'${o.id}')">
                    <strong>${o.name}</strong><br><small>${o.desc}</small>
                </button>`).join('') + `</div>`;
        } else {
            html += `<div class="path-ms-locked">Desbloqueia no nível ${ms.level}.</div>`;
        }
        html += `</div>`;
    });
    box.innerHTML = html;
}

async function choosePath(pathId) {
    const cat = (window._pathState?.paths_catalog || {})[pathId];
    if (!confirm(`Escolher o Caminho do ${cat ? cat.name : pathId}? Esta decisão é permanente.`)) return;
    await postPath({ action: 'choose_path', path: pathId });
}

async function choosePathAbility(milestone, abilityId) {
    const opt = (window._pathState?.milestones || [])
        .find(m => m.level === milestone)?.options.find(o => o.id === abilityId);
    if (!confirm(`Escolher "${opt ? opt.name : abilityId}"? A escolha do marco é permanente.`)) return;
    await postPath({ action: 'choose_ability', milestone, ability_id: abilityId });
}

async function postPath(body) {
    try {
        const resp = await fetch('/player/path', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const out = await resp.json();
        if (!resp.ok) { alert('⚠️ ' + (out.error || 'Falha')); return; }
        await renderTrainerPath();
        renderTrainerSkills();   // bônus de perícia aparecem na hora
    } catch (e) { alert('⚠️ Erro de conexão.'); }
}

// ============================================
// PERÍCIAS DO TREINADOR (13) — teste = d20 + mod (+prof); Sorte = ½ mod DET
// ============================================
async function renderTrainerSkills() {
    const grid = document.getElementById('trainer-skills-grid');
    if (!grid) return;
    try {
        const resp = await fetch('/api/skill/list');
        const data = await resp.json();
        window._skillData = data;
        const counter = document.getElementById('skill-prof-counter');
        if (counter) counter.textContent =
            `— proficiências: ${data.used_profs}/${data.max_profs} (prof. +${data.prof_bonus})`;
        grid.innerHTML = data.skills.map(s => {
            const sign = s.bonus >= 0 ? '+' : '';
            return `
            <div style="display:flex;align-items:center;gap:0.45rem;background:var(--darker);border-radius:var(--radius);padding:0.4rem 0.55rem;" title="${s.attribute_label} — ${s.description}">
                <input type="checkbox" ${s.proficient ? 'checked' : ''}
                       onchange="toggleSkillProf('${s.skill}')" title="Proficiência em ${s.skill}"
                       style="accent-color:var(--accent);cursor:pointer;">
                <span style="flex:1;font-size:0.85rem;">${s.emoji} ${s.skill}${s.half_mod ? ' <small style="opacity:0.6">(½ DET)</small>' : ''}</span>
                <strong style="min-width:34px;text-align:right;color:${s.bonus >= 0 ? 'var(--success,#4caf50)' : '#e53935'};">${sign}${s.bonus}</strong>
                <button type="button" class="btn btn-sm btn-dice" onclick="rollSkill('${s.skill}')" title="Rolar d20 ${sign}${s.bonus} e enviar ao Mestre">🎲</button>
            </div>`;
        }).join('') + `<div id="skill-roll-result" style="grid-column:1/-1;font-size:0.85rem;min-height:1.2rem;"></div>`;
    } catch(e) { console.error('renderTrainerSkills', e); }
}

async function toggleSkillProf(skill) {
    const profs = new Set(TRAINER_DATA.skill_profs || []);
    if (profs.has(skill)) {
        profs.delete(skill);
    } else {
        const max = window._skillData?.max_profs ?? 2;
        if (profs.size >= max) {
            alert(`Você só pode ter ${max} proficiências no seu nível (ganha +1 nos níveis 5, 9, 13 e 17).`);
            renderTrainerSkills();
            return;
        }
        profs.add(skill);
    }
    TRAINER_DATA.skill_profs = [...profs];
    try {
        await fetch('/player/trainer', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ skill_profs: TRAINER_DATA.skill_profs })
        });
    } catch(e) {}
    renderTrainerSkills();
}

async function rollSkill(skill) {
    const box = document.getElementById('skill-roll-result');
    try {
        const resp = await fetch('/api/skill/roll', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ skill })
        });
        const res = await resp.json();
        if (res.error) { if (box) box.innerHTML = `⚠️ ${res.error}`; return; }
        try { playSound && playSound('dice'); } catch(e) {}
        const sign = res.bonus >= 0 ? '+' : '';
        const flair = res.nat20 ? ' 🌟 <strong>NAT 20!</strong>' : res.nat1 ? ' 💀 <strong>NAT 1!</strong>' : '';
        if (box) box.innerHTML =
            `${res.skill_emoji} <strong>${res.skill}</strong> (${res.attribute_emoji} ${res.attribute}): ` +
            `d20(<strong>${res.roll}</strong>) ${sign}${res.bonus}${res.proficient ? ' (prof.)' : ''} = ` +
            `<strong style="color:var(--accent);">${res.total}</strong>${flair} — 📨 enviado ao Mestre.`;
    } catch(e) {
        if (box) box.innerHTML = '⚠️ Erro ao rolar. Tente de novo.';
    }
}

document.addEventListener('DOMContentLoaded', renderTrainerSkills);
document.addEventListener('DOMContentLoaded', renderTrainerPath);

// ============================================
// ROLAGEM DE MESA (livre + a pedido do Mestre)
// ============================================
const FREEROLL_ATTRS = [
    ['vinculo', '❤️ Vínculo'], ['tatica', '♟️ Tática'], ['conhecimento', '📖 Conhecimento'],
    ['agilidade', '🏃 Agilidade'], ['influencia', '👑 Influência'], ['determinacao', '🔥 Determinação'],
];
const FREEROLL_SKILLS = ['Afinidade','Ressonância','Análise','Comando','Pesquisa','Cuidados',
    'Atletismo','Exploração','Diplomacia','Presença','Coragem','Resiliência','Sorte'];

function _populateFreeRoll() {
    const sel = document.getElementById('freeroll-target');
    if (!sel || sel.dataset.ready) return;
    let html = '<optgroup label="Dado">';
    [4,6,8,10,12,20,100].forEach(d => html += `<option value="die:${d}">🎲 d${d}</option>`);
    html += '</optgroup><optgroup label="Atributo (d20 + mod)">';
    FREEROLL_ATTRS.forEach(([k,label]) => html += `<option value="attr:${k}">${label}</option>`);
    html += '</optgroup><optgroup label="Perícia (d20 + mod + prof)">';
    FREEROLL_SKILLS.forEach(s => html += `<option value="skill:${s}">🎲 ${s}</option>`);
    html += '</optgroup>';
    sel.innerHTML = html;
    sel.value = 'die:20';
    sel.dataset.ready = '1';
    document.getElementById('freeroll-physical')?.addEventListener('change', e => {
        document.getElementById('freeroll-manual')?.classList.toggle('hidden', !e.target.checked);
    });
}
document.addEventListener('DOMContentLoaded', _populateFreeRoll);

async function doFreeRoll(preset) {
    _populateFreeRoll();
    const sel = document.getElementById('freeroll-target');
    const raw = preset?.target || (sel ? sel.value : 'die:20');
    const [kind, val] = raw.split(':');
    const note = preset?.note ?? (document.getElementById('freeroll-note')?.value || '');
    const body = { kind, note };
    if (kind === 'die') body.die = parseInt(val);
    else if (kind === 'attr') body.attr = val;
    else if (kind === 'skill') body.skill = val;
    if (preset?.cd != null) body.cd = preset.cd;
    // dado físico: o jogador digita o valor rolado na mesa
    const physical = document.getElementById('freeroll-physical')?.checked;
    if (!preset && physical) {
        const m = parseInt(document.getElementById('freeroll-manual')?.value);
        if (!isNaN(m)) body.manual_roll = m;
    }
    const box = document.getElementById('freeroll-result');
    try {
        const resp = await fetch('/api/roll', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const r = await resp.json();
        if (!resp.ok) { if (box) box.textContent = '⚠️ ' + (r.error || 'Falha'); return; }
        try { playSound && playSound('dice'); } catch(e) {}
        const sign = r.bonus >= 0 ? '+' : '';
        const flair = r.nat20 ? ' 🌟 NAT 20!' : r.nat1 ? ' 💀 NAT 1!' : '';
        const bonusStr = (r.kind === 'die') ? '' : ` ${sign}${r.bonus}${r.proficient ? ' (prof.)' : ''}`;
        const cdStr = (r.cd != null) ? ` vs CD ${r.cd} → ${r.success ? '✅ Sucesso' : '❌ Falha'}` : '';
        if (box) box.innerHTML = `${r.emoji} <strong>${r.label}</strong>: ` +
            `${r.kind === 'die' ? '' : 'd20('}<strong>${r.roll}</strong>${r.kind === 'die' ? '' : ')'}${bonusStr} = ` +
            `<strong style="color:var(--accent);">${r.total}</strong>${flair}${cdStr} — 📨 enviado ao Mestre.`;
    } catch(e) { if (box) box.textContent = '⚠️ Erro de conexão.'; }
}

// 🎁 Presente do Mestre (Pokémon, item ou dinheiro) — atualiza na hora
socket.on('gift_received', (g) => {
    try { playSound && playSound('levelup'); } catch(e) {}
    const from = g.from || 'O Mestre';
    const noteStr = g.note ? ` — "${g.note}"` : '';
    if (g.kind === 'pokemon' && g.pokemon) {
        const p = g.pokemon;
        const label = `${p.is_shiny ? '✨ ' : ''}${p.nickname || p.name} (Nv.${p.level})`;
        showNotification(`🎁 ${from} te deu ${label}! Foi para o seu ${g.destination}.${noteStr}`, 'success');
        // recarrega a ficha para o time/PC novos aparecerem em tudo
        setTimeout(() => location.reload(), 2200);
        return;
    }
    // item e/ou dinheiro: aplica no estado local sem recarregar
    if (g.item) {
        const existing = (window.bagItems || []).find(b => b && (b.name || '').toLowerCase() === g.item.name.toLowerCase());
        if (existing) existing.qty = (existing.qty || 1) + g.item.qty;
        else { if (!window.bagItems) window.bagItems = []; window.bagItems.push({ name: g.item.name, qty: g.item.qty, file: nameToFile(g.item.name) }); }
        const te = (TRAINER_DATA.bag || []).find(b => b && (b.name || '').toLowerCase() === g.item.name.toLowerCase());
        if (te) te.qty = (te.qty || 1) + g.item.qty;
        else { if (!TRAINER_DATA.bag) TRAINER_DATA.bag = []; TRAINER_DATA.bag.push({ name: g.item.name, qty: g.item.qty }); }
        try { renderBagGrid(); refreshEnergyDrinkBtn(); } catch(e) {}
    }
    if (g.money) {
        TRAINER_DATA.money = g.total_money ?? ((TRAINER_DATA.money || 0) + g.money);
        const moneyEl = document.getElementById('shop-money-display');
        if (moneyEl) moneyEl.textContent = (TRAINER_DATA.money || 0).toLocaleString('pt-BR');
    }
    const parts = [];
    if (g.item) parts.push(`${g.item.qty}x ${g.item.name}`);
    if (g.money) parts.push(`₽${g.money.toLocaleString('pt-BR')}`);
    showNotification(`🎁 ${from} te deu ${parts.join(' e ')}!${noteStr}`, 'success');
});

// Mestre pediu um teste: mostra aviso com botão de rolar (usa a ficha)
socket.on('roll_request', (req) => {
    const labelMap = {
        vinculo:'❤️ Vínculo', tatica:'♟️ Tática', conhecimento:'📖 Conhecimento',
        agilidade:'🏃 Agilidade', influencia:'👑 Influência', determinacao:'🔥 Determinação',
    };
    const label = req.kind === 'die' ? `d${req.target}` : (labelMap[req.target] || req.target);
    const cdStr = req.cd != null ? ` (CD ${req.cd})` : '';
    const noteStr = req.note ? `: "${req.note}"` : '';
    const msg = `🎲 O Mestre pediu um teste de <strong>${label}</strong>${cdStr}${noteStr}`;
    const preset = { target: `${req.kind}:${req.target}`, note: req.note || '', cd: req.cd };
    if (typeof showRollRequestPrompt === 'function') showRollRequestPrompt(msg, preset);
    else if (confirm(msg.replace(/<[^>]+>/g, '') + '\n\nRolar agora?')) doFreeRoll(preset);
});

function showRollRequestPrompt(msgHtml, preset) {
    let ov = document.getElementById('roll-request-overlay');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'roll-request-overlay';
        ov.style.cssText = 'position:fixed;left:50%;bottom:1.5rem;transform:translateX(-50%);z-index:9999;background:var(--card-bg,#151b2b);border:2px solid var(--accent,#ffcb05);border-radius:12px;padding:0.8rem 1rem;box-shadow:0 8px 30px rgba(0,0,0,0.5);max-width:92vw;';
        document.body.appendChild(ov);
    }
    ov.innerHTML = `<div style="font-size:0.9rem;margin-bottom:0.5rem;">${msgHtml}</div>
        <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
            <button class="btn btn-small" onclick="document.getElementById('roll-request-overlay').remove()">Depois</button>
            <button class="btn btn-primary btn-small" id="roll-request-go">🎲 Rolar</button>
        </div>`;
    document.getElementById('roll-request-go').onclick = () => {
        ov.remove();
        doFreeRoll(preset);
    };
}

const TRAINER_ATTRS = ['vinculo','tatica','conhecimento','agilidade','influencia','determinacao'];
function updateModifiers() {
    TRAINER_ATTRS.forEach(attr => {
        const input = document.getElementById(`trainer-${attr}`);
        if (!input) return;
        const val = parseInt(input.value) || 10;
        const mod = Math.floor((val - 10) / 2);
        const el = document.getElementById(`mod-${attr}`);
        if (el) el.textContent = `(${mod >= 0 ? '+' : ''}${mod})`;
    });
    updateAttrPointBuy();
}

// ============================================
// POINT-BUY DOS ATRIBUTOS (base 10, teto 16, 20 pontos)
// ============================================
const ATTR_BASE = 10, ATTR_MAX = 16, ATTR_BUDGET = 20;

function attrPointsSpent() {
    let spent = 0;
    TRAINER_ATTRS.forEach(attr => {
        const v = parseInt(document.getElementById(`trainer-${attr}`)?.value) || ATTR_BASE;
        spent += Math.max(0, v - ATTR_BASE);
    });
    return spent;
}

function updateAttrPointBuy() {
    const spent = attrPointsSpent();
    const left = ATTR_BUDGET - spent;
    const leftEl = document.getElementById('attr-points-left');
    if (leftEl) {
        leftEl.textContent = left;
        leftEl.classList.toggle('attr-over', left < 0);
    }
    // habilita/desabilita botões conforme limites
    TRAINER_ATTRS.forEach(attr => {
        const box = document.getElementById(`trainer-${attr}`)?.closest('.attr-box');
        if (!box) return;
        const v = parseInt(document.getElementById(`trainer-${attr}`).value) || ATTR_BASE;
        const minus = box.querySelector('.attr-minus');
        const plus = box.querySelector('.attr-plus');
        if (minus) minus.disabled = v <= ATTR_BASE;
        if (plus) plus.disabled = v >= ATTR_MAX || left <= 0;
    });
}

function stepAttr(attr, delta) {
    const input = document.getElementById(`trainer-${attr}`);
    if (!input) return;
    let v = parseInt(input.value) || ATTR_BASE;
    const next = v + delta;
    if (next < ATTR_BASE || next > ATTR_MAX) return;
    if (delta > 0 && attrPointsSpent() >= ATTR_BUDGET) return;  // sem pontos
    input.value = next;
    updateModifiers();
}

function resetAttrPointBuy() {
    TRAINER_ATTRS.forEach(attr => {
        const input = document.getElementById(`trainer-${attr}`);
        if (input) input.value = ATTR_BASE;
    });
    updateModifiers();
}

async function saveAttrPointBuy() {
    const spent = attrPointsSpent();
    if (spent > ATTR_BUDGET) {
        alert(`⚠️ Você usou ${spent} pontos, mas só tem ${ATTR_BUDGET}. Ajuste antes de salvar.`);
        return;
    }
    const payload = {};
    TRAINER_ATTRS.forEach(attr => {
        payload[attr] = parseInt(document.getElementById(`trainer-${attr}`).value) || ATTR_BASE;
    });
    const btn = document.getElementById('attr-save-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Salvando...'; }
    try {
        const resp = await fetch('/player/trainer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const out = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            alert('⚠️ ' + (out.error || 'Não foi possível salvar os atributos.'));
        } else {
            // sincroniza o cache local para as perícias reflitam na hora
            if (window.TRAINER_DATA) Object.assign(TRAINER_DATA, payload);
            renderTrainerSkills();
            alert('✅ Atributos salvos!');
        }
    } catch(e) {
        alert('⚠️ Erro de conexão ao salvar.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Salvar atributos'; }
    }
}

// Badge toggle
function toggleBadge(index) {
    const badges = TRAINER_DATA.badges || [];
    const slot = document.querySelector(`.badge-slot[data-badge="${index}"]`);
    if (badges.includes(index)) {
        badges.splice(badges.indexOf(index), 1);
        slot.classList.remove('earned');
    } else {
        badges.push(index);
        slot.classList.add('earned');
    }
    TRAINER_DATA.badges = badges;
    fetch('/player/trainer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ badges })
    });
}

// ============================================
// MAP - VISITED ROUTES
// ============================================
function markRouteVisited(routeId) {
    const visited = TRAINER_DATA.visited_routes || [];
    if (!visited.includes(routeId)) {
        visited.push(routeId);
        TRAINER_DATA.visited_routes = visited;
        fetch('/player/trainer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ visited_routes: visited })
        });
        renderMapRoutes();
    }
}

function unmarkRoute(routeId) {
    const visited = TRAINER_DATA.visited_routes || [];
    const idx = visited.indexOf(routeId);
    if (idx > -1) {
        visited.splice(idx, 1);
        TRAINER_DATA.visited_routes = visited;
        fetch('/player/trainer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ visited_routes: visited })
        });
        renderMapRoutes();
    }
}

function renderMapRoutes() {
    const section = document.getElementById('map-routes-section');
    const visited = TRAINER_DATA.visited_routes || [];
    let html = '<h4>Rotas:</h4><div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.5rem;">';
    for (const [routeId, route] of Object.entries(ROUTES_DATA)) {
        const isVisited = visited.includes(routeId);
        html += `<button class="btn btn-sm ${isVisited ? 'btn-success' : 'btn-secondary'}" 
                  onclick="${isVisited ? `unmarkRoute('${routeId}')` : `markRouteVisited('${routeId}')`}">
                  ${isVisited ? '✓ ' : ''}${route.name}</button>`;
    }
    html += '</div>';
    if (visited.length > 0) {
        html += `<p style="margin-top:0.5rem;color:var(--text-muted);">${visited.length} rotas visitadas</p>`;
    }
    section.innerHTML = html;
}

// ============================================
// INIT
// ============================================
document.addEventListener('DOMContentLoaded', () => {
    updateModifiers();
    renderMapRoutes();
    // Listen for attribute changes
    TRAINER_ATTRS.forEach(attr => {
        document.getElementById(`trainer-${attr}`)?.addEventListener('input', updateModifiers);
    });
});

// ============================================
// MEGA EVOLUTION
// ============================================
let megaUsedThisBattle = false;

async function checkMegaAvailable() {
    // Read bag from TRAINER_DATA (now array of {name, qty, file} objects)
    const bagItems = window.bagItems || TRAINER_DATA.bag || [];
    const bag = Array.isArray(bagItems) ? bagItems.map(i => typeof i === 'string' ? i : (i.name || '')).join(' ').toLowerCase() : '';
    
    const hasKeyStone = bag.includes('pedra-chave') || bag.includes('pedra chave') || bag.includes('key stone') || bag.includes('mega ring') || bag.includes('mega bracelete');
    
    if (!hasKeyStone || megaUsedThisBattle) {
        hideElement('btn-mega-evolve');
        return;
    }
    
    const poke = window.currentBattleData?.playerPokemon;
    if (!poke) { hideElement('btn-mega-evolve'); return; }
    
    const heldItem = (poke.heldItem || '').toLowerCase();
    if (!heldItem.includes('ite') && !heldItem.includes('mega')) {
        hideElement('btn-mega-evolve');
        return;
    }
    
    // Check if this pokemon has mega data
    const pokeName = poke.name || '';
    try {
        const resp = await fetch(`/api/mega/${encodeURIComponent(pokeName)}`);
        const megas = await resp.json();
        if (megas && megas.length > 0) {
            window.megaData = megas;
            showElement('btn-mega-evolve');
            return;
        }
    } catch(e) { console.error('Mega check failed:', e); }
    hideElement('btn-mega-evolve');
}

function megaEvolve() {
    if (!window.megaData || window.megaData.length === 0) return;
    
    // If multiple megas (like Charizard X/Y), let player choose
    let chosen = window.megaData[0];
    if (window.megaData.length > 1) {
        const options = window.megaData.map((m, i) => `${i+1}. ${m.megaName} (${m.stone})`).join('\n');
        const pick = prompt(`Escolha a Mega Evolução:\n${options}\nDigite o número:`);
        const idx = parseInt(pick) - 1;
        if (idx >= 0 && idx < window.megaData.length) chosen = window.megaData[idx];
        else return;
    }
    
    megaUsedThisBattle = true;
    hideElement('btn-mega-evolve');
    
    // Apply bonuses visually
    const bonuses = chosen.bonuses || {};
    const poke = window.currentBattleData.playerPokemon;

    // v2: cada ponto de bônus antigo vira +8% no stat real correspondente
    // (chaves legadas do mega_stones.json: STR→ATK, DEX→SPE, CON→DEF,
    //  INT→SPA, WIS→SPD; 'ac' vira defesa geral: DEF e SPD)
    if (poke.stats) applyMegaBonusesV2(poke.stats, bonuses);
    if (chosen.newTypes) poke.types = chosen.newTypes;

    // Update UI (nível fica no badge — não repetir no nome)
    const nameEl = document.getElementById('battle-player-name-full');
    nameEl.textContent = `🔮 ${chosen.megaName}`;
    nameEl.style.color = 'var(--accent)';
    const megaLvlBadge = document.getElementById('battle-player-level-badge');
    if (megaLvlBadge) megaLvlBadge.textContent = `Nv.${poke.level}`;

    if (chosen.newTypes) {
        document.getElementById('battle-player-types').innerHTML = formatTypes(chosen.newTypes);
    }
    const playerStats = document.getElementById('battle-player-stats');
    if (poke.stats) {
        playerStats.innerHTML = Object.entries(poke.stats).map(([k,v]) => 
            `<span>${k} <strong>${v}</strong></span>`
        ).join('');
    }
    
    addBattleLog(`🔮 <strong>MEGA EVOLUÇÃO!</strong> ${poke.nickname || poke.name} → ${chosen.megaName}!`);
    addBattleLog(`  Habilidade: ${chosen.ability || '-'} | ${megaBonusLabel(bonuses)}`);

    // Notify server/master
    socket.emit('mega_evolve', { side: 'player', stone_name: chosen.stone });
}

// Converte os bônus legados do mega_stones.json em multiplicadores v2
const MEGA_KEY_MAP = { STR: 'ATK', DEX: 'SPE', CON: 'DEF', INT: 'SPA', WIS: 'SPD' };
function applyMegaBonusesV2(stats, bonuses) {
    for (const [oldKey, newKey] of Object.entries(MEGA_KEY_MAP)) {
        const pts = bonuses[oldKey] || 0;
        if (pts && stats[newKey]) stats[newKey] = Math.round(stats[newKey] * (1 + 0.08 * pts));
    }
    const acPts = bonuses.ac || 0;
    if (acPts) {
        ['DEF', 'SPD'].forEach(k => {
            if (stats[k]) stats[k] = Math.round(stats[k] * (1 + 0.04 * acPts));
        });
    }
}
function megaBonusLabel(bonuses) {
    const parts = [];
    for (const [oldKey, newKey] of Object.entries(MEGA_KEY_MAP)) {
        if (bonuses[oldKey]) parts.push(`${newKey} +${bonuses[oldKey] * 8}%`);
    }
    if (bonuses.ac) parts.push(`DEF/SPD +${bonuses.ac * 4}%`);
    return parts.length ? `Bônus: ${parts.join(', ')}` : 'Bônus: —';
}

// Listen for wild mega (master triggered)
socket.on('mega_evolved', (data) => {
    if (data.side === 'wild') {
        const bonuses = data.bonuses || {};
        const nameEl = document.getElementById('battle-enemy-name-full');
        nameEl.textContent = `🔮 ${data.mega_name} (MEGA!)`;
        nameEl.style.color = '#ff6b9d';
        addBattleLog(`🔮 <strong>O Pokémon Selvagem MEGA EVOLUIU!</strong> → ${data.mega_name}!`);
        addBattleLog(`  Nova habilidade: ${data.ability} | ${megaBonusLabel(bonuses)}`);
        // Reflete o boost nos stats do inimigo em memória (dano recebido/causado)
        const enemyPoke = window.currentBattleData?.enemy;
        if (enemyPoke?.stats) applyMegaBonusesV2(enemyPoke.stats, bonuses);
        // Re-estampa a energia por TIPO da arena (C14): megas mudam de tipo e
        // o servidor manda new_types em PT-BR — normaliza pro mapa EN do CSS
        if (Array.isArray(data.new_types) && data.new_types.length) {
            const _pt2en = { 'fogo': 'fire', 'água': 'water', 'agua': 'water',
                'planta': 'grass', 'elétrico': 'electric', 'eletrico': 'electric',
                'gelo': 'ice', 'lutador': 'fighting', 'veneno': 'poison',
                'terra': 'ground', 'voador': 'flying', 'psíquico': 'psychic',
                'psiquico': 'psychic', 'inseto': 'bug', 'pedra': 'rock',
                'fantasma': 'ghost', 'dragão': 'dragon', 'dragao': 'dragon',
                'sombrio': 'dark', 'aço': 'steel', 'aco': 'steel',
                'fada': 'fairy', 'normal': 'normal' };
            const _t = String(data.new_types[0] || '').toLowerCase();
            document.getElementById('battle-area')
                ?.setAttribute('data-wild-type', _pt2en[_t] || _t);
        }
    }
});

// ============================================
// SWITCH POKEMON IN BATTLE
// ============================================
// ── Carrossel de escolha de Pokémon (com sprite) ──
// cards: [{number, is_shiny, name, level, hp, maxHp, tag, cls, onclick}]
// cls: '' | 'current' | 'disabled'; tag: rótulo pequeno ("(ativo)", "☠️ não obedece"...)
function pokeCarouselHtml(cards) {
    const inner = cards.map(c => {
        const pct = c.maxHp ? Math.max(0, Math.min(100, Math.round(100 * c.hp / c.maxHp))) : 0;
        const hpCls = pct <= 20 ? 'low' : pct <= 50 ? 'mid' : '';
        const spr = c.number
            ? `<img src="${getPokemonSpriteUrl(c.number, c.is_shiny)}" alt=""${c.is_shiny ? ' class="sprite-shiny"' : ''}>`
            : '<div style="font-size:2.2rem;line-height:56px;">🔴</div>';
        return `<div class="poke-card ${c.cls || ''}"${(!c.cls && c.onclick) ? ` onclick="${c.onclick}"` : ''}>
            ${spr}
            <div class="pc-name">${c.name}</div>
            <div class="pc-sub">Nv.${c.level} · ${c.hp}/${c.maxHp} HP</div>
            <div class="pc-hpbox"><div class="pc-hp ${hpCls}" style="width:${pct}%"></div></div>
            ${c.tag ? `<span class="pc-tag">${c.tag}</span>` : ''}
        </div>`;
    }).join('');
    return `<div class="poke-carousel">${inner}</div>`;
}

// Entrada em cascata dos cards (stagger) — chamar DEPOIS de inserir no DOM
function pokeCarouselFx(rootEl) {
    if (!rootEl || !window.FX || !FX.staggerIn) return;
    FX.staggerIn(rootEl.querySelectorAll('.poke-card'));
}

// Monta os cards do MEU time para os fluxos de troca (estados compartilhados)
function _teamCarouselCards(isCurrentFn, isBlockedFn, onclickFn) {
    return (playerTeam || []).map((p, i) => {
        const hp = (p.currentHp !== undefined && p.currentHp !== null) ? p.currentHp : (p.maxHp || 20);
        const isCurrent = isCurrentFn(p, i);
        const isFainted = hp <= 0;
        const disobeys = !pokeObeys(p);
        const blocked = isBlockedFn ? isBlockedFn(p, i) : false;
        const cls = isCurrent ? 'current' : (isFainted || disobeys || blocked) ? 'disabled' : '';
        const tag = isCurrent ? '(em batalha)' : isFainted ? '(desmaiado)'
            : disobeys ? '☠️ não obedece' : blocked ? '(bloqueado)' : '';
        return {
            number: p.number, is_shiny: p.is_shiny,
            name: p.nickname || p.name, level: p.level,
            hp: hp, maxHp: p.maxHp || 20, tag: tag, cls: cls,
            onclick: cls ? '' : onclickFn(i),
        };
    });
}

function switchPokemon() {
    if (window.currentTurn !== 'player') { alert('Não é seu turno!'); return; }
    // Trapping moves — player cannot switch
    if (window._playerTrapped) {
        addBattleLog(`🔒 Não pode trocar! ${window._playerTrappedBy || 'Trapping move'} está impedindo a troca!`);
        return;
    }
    
    const currentPoke = window.currentBattleData?.playerPokemon;
    const list = document.getElementById('switch-pokemon-list');

    // Carrossel com sprites (rolagem horizontal + entrada em cascata)
    list.innerHTML = pokeCarouselHtml(_teamCarouselCards(
        (p) => p.name === currentPoke?.name && p.level === currentPoke?.level,
        null,
        (i) => `confirmSwitch(${i})`));

    showElement('switch-pokemon-modal');
    pokeCarouselFx(list);
}

async function confirmSwitch(teamIdx) {
    hideElement('switch-pokemon-modal');
    
    let newPoke = playerTeam[teamIdx];
    
    // Fetch full data
    try {
        const resp = await fetch(`/api/pokemon?search=${encodeURIComponent(newPoke.name)}`);
        const results = await resp.json();
        if (results.length > 0) {
            const api = results[0];
            newPoke.number = api.number;
            if (!newPoke.stats || !newPoke.stats.STR) newPoke.stats = api.stats;
            if (!newPoke.types || newPoke.types.length === 0) newPoke.types = api.types;
            if (!newPoke.speed) newPoke.speed = api.speed;
            if (!newPoke.moves || newPoke.moves.length === 0) newPoke.moves = api.startingMoves || [];
            if (!newPoke.vulnerabilities) newPoke.vulnerabilities = api.vulnerabilities;
            if (!newPoke.resistances) newPoke.resistances = api.resistances;
            if (!newPoke.immunities) newPoke.immunities = api.immunities;
        }
    } catch(e) {}
    
    // Update battle data
    window.currentBattleData.playerPokemon = newPoke;
    // v3: Pokémon novo tem cooldowns próprios (o servidor corrige via
    // action_blocked se divergir); momentum zera na troca
    window._playerCooldowns = {}; window._playerMomentum = 0; window._playerLastMove = null;
    _renderMomentumBadge();

    // Update UI
    const pNum = newPoke.number || 0;
    const switchSpriteEl = document.getElementById('battle-player-sprite');
    switchSpriteEl.src = pNum ? getPokemonSpriteUrl(pNum, newPoke.is_shiny) : '';
    switchSpriteEl.classList.toggle('sprite-shiny', !!newPoke.is_shiny);
    // limpa 'faint-anim' (deixado pelo Pokémon anterior desmaiado, que escondia
    // o sprite) e re-anima a entrada — senão o novo Pokémon "não aparece"
    battleSpriteEnter('battle-player-sprite', 'player');
    // nome SEM nível (o nível vive no badge separado — senão vira "Nv.36Nv.20")
    document.getElementById('battle-player-name-full').textContent = newPoke.nickname || newPoke.name;
    const swLvlBadge = document.getElementById('battle-player-level-badge');
    if (swLvlBadge) swLvlBadge.textContent = `Nv.${newPoke.level}`;
    document.getElementById('battle-player-types').innerHTML = formatTypes(newPoke.types || []);
    const pHp = newPoke.currentHp || newPoke.maxHp || 20;
    const pMax = newPoke.maxHp || 20;
    document.getElementById('battle-player-hp-text-full').textContent = `${pHp}/${pMax} HP`;
    setHpBar('battle-player-hp-bar-full', pHp, pMax);
    document.getElementById('battle-player-ac').textContent = newPoke.ac || 10;
    document.getElementById('battle-player-speed').textContent = newPoke.speed || '30ft';
    
    if (newPoke.stats) {
        document.getElementById('battle-player-stats').innerHTML = Object.entries(newPoke.stats).map(([k,v]) => 
            `<span>${k} <strong>${v}</strong></span>`
        ).join('');
    }
    
    // Reload moves
    const pMoves = newPoke.moves || [];
    await loadMovesData(pMoves);
    document.getElementById('battle-player-moves').innerHTML = pMoves.map(m => renderMoveButton(m, true)).join('');
    
    addBattleLog(`🔄 Trocou para <strong>${newPoke.nickname || newPoke.name}</strong>! (gasta ação)`);

    // Intimidate: if new Pokémon has Intimidate, reduce enemy ATK
    const newAbility = (newPoke.ability || '').toLowerCase();
    if (newAbility === 'intimidate') {
        window._wildIntimidateMod = (window._wildIntimidateMod || 0) - 2;
        addBattleLog(`😤 <strong>Intimidate!</strong> ${newPoke.nickname || newPoke.name} reduziu o ATK do inimigo em 2 estágios!`);
    }
    // Natural Cure: if previous poke had Natural Cure, clear its status
    const prevAbility = (window.currentBattleData?.playerPokemon?.ability || '').toLowerCase();
    if (prevAbility === 'natural cure' && window._playerStatus) {
        window._playerStatus = null;
        addBattleLog(`💚 <strong>Natural Cure</strong> curou o status ao trocar!`);
    }
    // Regenerator: heal 1/3 HP when switching out
    if (prevAbility === 'regenerator') {
        const prevPoke = window.currentBattleData.playerPokemon;
        const healAmt = Math.max(1, Math.floor((prevPoke.maxHp || prevPoke.hp || 20) / 3));
        const prevTeamSlot = playerTeam.findIndex(p => (p.name === prevPoke.name || p.nickname === prevPoke.nickname));
        if (prevTeamSlot >= 0) {
            playerTeam[prevTeamSlot].currentHp = Math.min(playerTeam[prevTeamSlot].maxHp, (playerTeam[prevTeamSlot].currentHp || 0) + healAmt);
            addBattleLog(`♻️ <strong>Regenerator!</strong> ${prevPoke.nickname || prevPoke.name} recuperou ${healAmt} HP!`);
            refreshTeamDisplay();
        }
    }

    // Reset faint flag so next battle_update doesn't re-trigger the faint message
    window._playerFaintLogged = false;

    // Switching uses the action - pass turn. O servidor lê o HP do time REAL
    // pelo new_index (o HP do payload não é confiado — era HP infinito forjado).
    socket.emit('battle_action', {
        action_by: 'player', action_type: 'switch', new_index: teamIdx,
        move_name: `Trocou → ${newPoke.name}`, damage: 0, message: 'Troca de Pokémon'
    });
    
    // Check mega for new pokemon
    megaUsedThisBattle = false;
    checkMegaAvailable();
}

// ============================================
// VISUAL BAG SYSTEM
// ============================================
window.bagItems = [];
window.allItemSprites = [];

async function loadItemSprites() {
    try {
        const resp = await fetch('/api/items');
        window.allItemSprites = await resp.json();
    } catch(e) { window.allItemSprites = []; }
}

function initBag() {
    // Convert legacy bag (array of strings) to new format (array of objects)
    const rawBag = TRAINER_DATA.bag || [];
    if (rawBag.length > 0 && typeof rawBag[0] === 'string') {
        // Legacy format: "5 Pokébolas" or "Poção"
        window.bagItems = rawBag.map(line => {
            const match = line.match(/^(\d+)\s+(.+)$/);
            if (match) {
                return { name: match[2].trim(), qty: parseInt(match[1]), file: nameToFile(match[2].trim()) };
            }
            return { name: line.trim(), qty: 1, file: nameToFile(line.trim()) };
        }).filter(i => i.name);
    } else if (rawBag.length > 0 && typeof rawBag[0] === 'object') {
        window.bagItems = rawBag;
    } else {
        window.bagItems = [];
    }
    renderBag();
    refreshEnergyDrinkBtn();
}

// Mostra o botão de Energy Drink só quando o jogador tem o item na bolsa
function refreshEnergyDrinkBtn() {
    const btn = document.getElementById('btn-energy-drink');
    if (!btn) return;
    const has = (window.bagItems || []).some(i =>
        i && (i.name || '').toLowerCase() === 'energy drink' && (i.qty || 0) > 0);
    btn.classList.toggle('hidden', !has);
}

function nameToFile(name) {
    // Try to find a matching sprite file
    const normalized = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, '');
    const found = window.allItemSprites.find(i => 
        i.file.replace('.png', '') === normalized ||
        i.name.toLowerCase() === name.toLowerCase()
    );
    return found ? found.file : null;
}

function renderBag() {
    const grid = document.getElementById('bag-grid');
    if (!grid) return;
    if (window.bagItems.length === 0) {
        grid.innerHTML = '<p class="empty-state" style="grid-column:1/-1;">Bolsa vazia. Use a busca acima para adicionar itens.</p>';
        return;
    }
    grid.innerHTML = window.bagItems.map((item, idx) => {
        const imgSrc = item.file ? `/static/img/items/${item.file}` : '/static/img/pokeball-icon.svg';
        const usable = !!medicineKind(item.name);   // 💊 medicina usa fora de batalha
        return `
            <div class="bag-item" title="${item.name}">
                <button class="bag-item-remove" onclick="removeBagItem(${idx})">×</button>
                <span class="bag-item-qty">${item.qty}</span>
                <img src="${imgSrc}" alt="${item.name}" onerror="this.src='/static/img/pokeball-icon.svg'">
                <span class="bag-item-name">${item.name}</span>
                <div class="bag-item-qty-controls">
                    <button onclick="changeBagQty(${idx}, -1)">−</button>
                    <button onclick="changeBagQty(${idx}, 1)">+</button>
                </div>
                ${usable ? `<button class="btn btn-sm btn-primary" style="width:100%;margin-top:0.25rem;" onclick="useMedicineItem(${idx})">💊 Usar</button>` : ''}
            </div>
        `;
    }).join('');
}

// ── 💊 Medicina fora de batalha (espelha MEDICINE_ITEMS do servidor) ──
// kind: 'heal' | 'cure' | 'revive' — decide quais alvos fazem sentido.
function medicineKind(name) {
    const n = (name || '').toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '').replace(/s$/, '');
    const heal = ['pocao', 'potion', 'superpocao', 'superpotion', 'hiperpocao',
                  'hyperpotion', 'pocaomaxima', 'maxpotion', 'restauracao', 'fullrestore'];
    const cure = ['antidoto', 'antidote', 'curaqueimadura', 'burnheal', 'curagelo',
                  'iceheal', 'despertar', 'awakening', 'curaparalisia', 'paralyzeheal',
                  'curatotal', 'fullheal'];
    const revive = ['reviver', 'revive', 'revivermax', 'maxrevive'];
    if (heal.includes(n)) return 'heal';
    if (cure.includes(n)) return 'cure';
    if (revive.includes(n)) return 'revive';
    return null;
}

function useMedicineItem(bagIdx) {
    const item = (window.bagItems || [])[bagIdx];
    if (!item) return;
    const kind = medicineKind(item.name);
    let ov = document.getElementById('use-item-overlay');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'use-item-overlay';
        ov.style.cssText = 'position:fixed;inset:0;z-index:9997;display:flex;align-items:center;justify-content:center;padding:1rem;background:rgba(6,10,20,0.92);';
        document.body.appendChild(ov);
    }
    ov.style.display = 'flex';
    const cards = (playerTeam || []).map((p, i) => {
        const hp = (p.currentHp !== undefined && p.currentHp !== null) ? p.currentHp : (p.maxHp || 20);
        const fainted = hp <= 0;
        // Reviver mira desmaiados; cura/poção mira quem está de pé
        const selectable = kind === 'revive' ? fainted : !fainted;
        return {
            number: p.number, is_shiny: p.is_shiny,
            name: p.nickname || p.name, level: p.level,
            hp: hp, maxHp: p.maxHp || 20,
            cls: selectable ? '' : 'disabled',
            tag: fainted ? '(desmaiado)' : '',
            onclick: selectable ? `applyMedicine(${bagIdx}, ${i})` : '',
        };
    });
    ov.innerHTML = `
        <div style="max-width:520px;width:100%;background:var(--card-bg,#151b2b);border:2px solid var(--accent,#ffcb05);border-radius:16px;padding:1rem 1.2rem;">
            <div style="font-weight:800;">💊 Usar ${item.name} em quem?</div>
            ${pokeCarouselHtml(cards)}
            <div id="use-item-log" style="font-size:0.82rem;margin-top:0.4rem;"></div>
            <button class="btn btn-secondary" style="width:100%;margin-top:0.5rem;" onclick="document.getElementById('use-item-overlay').style.display='none'">Cancelar</button>
        </div>`;
    pokeCarouselFx(ov);
}

async function applyMedicine(bagIdx, teamIdx) {
    const item = (window.bagItems || [])[bagIdx];
    const logEl = document.getElementById('use-item-log');
    if (!item) return;
    try {
        const r = await fetch('/player/use-item', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ item_name: item.name, target_idx: teamIdx,
                                   target_uid: (playerTeam[teamIdx] || {}).uid })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) {
            if (logEl) logEl.innerHTML = `<span style="color:#e53935;">❌ ${d.error || 'Falha ao usar o item'}</span>`;
            return;
        }
        window.bagItems = d.bag || window.bagItems;
        const p = playerTeam[teamIdx];
        if (p && d.pokemon) {
            p.currentHp = d.pokemon.currentHp;
            if (d.pokemon.status === undefined || d.pokemon.status === null) delete p.status;
        }
        renderBag();
        try { if (typeof renderTeam === 'function') renderTeam(); } catch (e) {}
        if (logEl) logEl.innerHTML = (d.log || []).map(l => `<div>• ${l}</div>`).join('');
        const healed = d.pokemon && typeof d.pokemon.currentHp === 'number';
        try {
            const ovCard = document.getElementById('use-item-overlay');
            if (window.FX && FX.damagePop && healed && d.dice) FX.damagePop(ovCard, `+${d.dice.total}`, 'heal');
        } catch (e) {}
        showNotification((d.log || [])[0] || '💊 Item usado!', 'success');
        setTimeout(() => { const o = document.getElementById('use-item-overlay'); if (o) o.style.display = 'none'; }, 1600);
    } catch (e) {
        if (logEl) logEl.innerHTML = '<span style="color:#e53935;">❌ Erro de conexão.</span>';
    }
}

function addBagItem() {
    const searchInput = document.getElementById('bag-item-search');
    const qtyInput = document.getElementById('bag-item-qty');
    const name = searchInput.value.trim();
    const qty = parseInt(qtyInput.value) || 1;
    if (!name) return;
    
    // Check if already exists
    const existing = window.bagItems.find(i => i.name.toLowerCase() === name.toLowerCase());
    if (existing) {
        existing.qty += qty;
    } else {
        window.bagItems.push({ name, qty, file: nameToFile(name) });
    }
    
    searchInput.value = '';
    qtyInput.value = '1';
    document.getElementById('bag-item-results').innerHTML = '';
    renderBag();
}

function removeBagItem(idx) {
    window.bagItems.splice(idx, 1);
    renderBag();
}

function changeBagQty(idx, delta) {
    window.bagItems[idx].qty = Math.max(0, window.bagItems[idx].qty + delta);
    if (window.bagItems[idx].qty <= 0) {
        window.bagItems.splice(idx, 1);
    }
    renderBag();
}

// Bag item search autocomplete
document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('bag-item-search');
    const resultsDiv = document.getElementById('bag-item-results');
    if (!searchInput) return;
    
    searchInput.addEventListener('input', () => {
        const query = searchInput.value.toLowerCase().trim();
        if (query.length < 2) { resultsDiv.innerHTML = ''; return; }
        
        const matches = window.allItemSprites.filter(i => 
            i.name.toLowerCase().includes(query)
        ).slice(0, 12);
        
        resultsDiv.innerHTML = matches.map(item => `
            <div class="autocomplete-item" onclick="selectBagItem('${item.name.replace(/'/g, "\\'")}', '${item.file}')">
                <img src="/static/img/items/${item.file}" width="20" height="20" style="image-rendering:pixelated;vertical-align:middle;margin-right:0.5rem;">
                ${item.name}
            </div>
        `).join('');
    });
    
    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addBagItem(); }
    });
    
    // Close on click outside
    document.addEventListener('click', (e) => {
        if (!searchInput.contains(e.target) && !resultsDiv.contains(e.target)) {
            resultsDiv.innerHTML = '';
        }
    });
});

function selectBagItem(name, file) {
    document.getElementById('bag-item-search').value = name;
    document.getElementById('bag-item-results').innerHTML = '';
    // Auto-set file for this item
    window._selectedItemFile = file;
}

// Override nameToFile to use selection when available
const _origNameToFile = nameToFile;
function nameToFileWithCache(name) {
    if (window._selectedItemFile) {
        const f = window._selectedItemFile;
        window._selectedItemFile = null;
        return f;
    }
    return _origNameToFile(name);
}
// Patch addBagItem to use it
const _origAddBagItem = addBagItem;

// ============================================
// AVATAR UPLOAD
// ============================================
async function uploadAvatar(input) {
    if (!input.files || !input.files[0]) return;
    const formData = new FormData();
    formData.append('avatar', input.files[0]);
    
    try {
        const resp = await fetch('/player/avatar', { method: 'POST', body: formData });
        const data = await resp.json();
        if (data.success) {
            document.getElementById('trainer-avatar-img').src = data.avatar_url + '?t=' + Date.now();
        } else {
            alert('Erro: ' + (data.error || 'Falha no upload'));
        }
    } catch(e) {
        alert('Erro no upload da imagem');
    }
}

// ============================================
// SPECIALIZATION AUTOCOMPLETE
// ============================================
const SPECIALIZATIONS_LIST = [
    // Treinador Ás
    'Líder Nato', 'Estrategista', 'Comandante de Batalha',
    // Versátil
    'Piromaníaco', 'Nadador', 'Alpinista', 'Acrobata', 'Lutador',
    'Naturalista', 'Músico', 'Cozinheiro', 'Inventor',
    // Mentor Pokémon
    'Criador', 'Curandeiro', 'Treinador de Pokémon',
    // Pesquisador
    'Arqueólogo', 'Biólogo', 'Paleontólogo', 'Químico', 'Meteorologista',
    'Geólogo', 'Tecnólogo', 'Professor',
    // Colecionador Pokémon
    'Caçador de Shinies', 'Completista', 'Colecionador de Fósseis',
    // Extras comuns
    'Detetive', 'Guarda', 'Médico', 'Artista', 'Explorador',
    'Pirata', 'Ninja', 'Cavaleiro', 'Ranger', 'Coordenador',
    'Cientista', 'Ferreiro', 'Pescador', 'Surfista',
    'Mergulhador', 'Ciclista', 'Corredor', 'Ladrão',
    'Espião', 'Diplomata', 'Comerciante', 'Fazendeiro'
];

document.addEventListener('DOMContentLoaded', () => {
    const specInput = document.getElementById('trainer-specializations');
    const specResults = document.getElementById('spec-autocomplete');
    if (!specInput || !specResults) return;
    
    specInput.addEventListener('input', () => {
        const val = specInput.value;
        // Get the last part after comma
        const parts = val.split(',');
        const query = parts[parts.length - 1].trim().toLowerCase();
        
        if (query.length < 1) { specResults.innerHTML = ''; return; }
        
        const matches = SPECIALIZATIONS_LIST.filter(s => 
            s.toLowerCase().includes(query)
        ).slice(0, 8);
        
        if (matches.length === 0) { specResults.innerHTML = ''; return; }
        
        specResults.innerHTML = matches.map(s => `
            <div class="autocomplete-item" onclick="selectSpecialization('${s}')">${s}</div>
        `).join('');
    });
    
    specInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') specResults.innerHTML = '';
    });
    
    document.addEventListener('click', (e) => {
        if (!specInput.contains(e.target) && !specResults.contains(e.target)) {
            specResults.innerHTML = '';
        }
    });
});

function selectSpecialization(spec) {
    const input = document.getElementById('trainer-specializations');
    const parts = input.value.split(',');
    parts[parts.length - 1] = ' ' + spec;
    input.value = parts.join(',').replace(/^,\s*/, '').replace(/\s+,/g, ',');
    document.getElementById('spec-autocomplete').innerHTML = '';
    input.focus();
}

// ============================================
// INIT BAG ON PAGE LOAD
// ============================================
document.addEventListener('DOMContentLoaded', async () => {
    await loadItemSprites();
    initBag();
    // Refresh team from server to pick up evolutionInfo and any server-side enrichment
    try {
        const r = await fetch('/player/team-data');
        const team = await r.json();
        if (Array.isArray(team)) {
            playerTeam = team;
            TRAINER_DATA.team = team;
            refreshTeamDisplay();
        }
    } catch(e) {}
    // Depois do time fresco: retoma batalha ativa perdida num refresh
    try { await resumeActiveBattle(); } catch(e) { console.error('resumeActiveBattle:', e); }
});

// 🔌 Reconectou (tela desbloqueou, wi-fi voltou): re-busca a batalha em vez
// de continuar com HP/turno velhos (era o travamento mais comum da mesa).
window.onSocketReconnect = () => { resumeActiveBattle(); };


// ============================================
// PVP ARENA SYSTEM (Full Battle UI)
// ============================================
window.pvpState = { inArena: false, battleId: null, youAre: null, battleData: null };

// Join arena when tab is clicked
document.addEventListener('DOMContentLoaded', () => {
    const pvpTab = document.querySelector('[data-tab="pvp"]');
    if (pvpTab) {
        pvpTab.addEventListener('click', () => {
            if (!window.pvpState.inArena) {
                socket.emit('pvp_join_arena', {});
                window.pvpState.inArena = true;
            }
            loadTransferTargets();
        });
    }
});

// Receive player list
socket.on('pvp_arena_players', (players) => {
    renderPvpPlayers(players);
});

socket.on('pvp_player_joined', () => {
    socket.emit('pvp_join_arena', {});
});

function renderPvpPlayers(players) {
    const container = document.getElementById('pvp-players-list');
    if (!container) return;
    if (players.length === 0) {
        container.innerHTML = '<p class="empty-state">Nenhum oponente disponível.</p>';
        return;
    }
    container.innerHTML = players.map(p => {
        const isSelf = !p.is_npc && (p.name === TRAINER_DATA.name);
        const npcBadge = p.is_npc
            ? `<span style="background:#7b1fa2;color:#fff;padding:0.05rem 0.4rem;border-radius:8px;font-size:0.7rem;margin-left:0.3rem;">🤖 NPC${p.npc_class ? ' · ' + p.npc_class : ''}</span>` : '';
        return `
            <div class="pvp-player-card ${isSelf ? 'is-self' : ''}">
                <span class="pvp-player-name">${p.name}${npcBadge}</span>
                <span class="pvp-player-level">Nv.${p.level} | ${p.team_size} Pokémon</span>
                ${!isSelf ? `
                    <div style="display:flex;gap:0.3rem;margin-top:0.3rem;">
                        <button class="btn btn-sm btn-danger" onclick="sendPvpChallenge('${p.id}', '${p.name.replace(/'/g, '')}', 'official')">⚔️ Oficial</button>
                        <button class="btn btn-sm btn-warning" onclick="sendPvpChallenge('${p.id}', '${p.name.replace(/'/g, '')}', 'street')">🥊 Rua</button>
                    </div>
                ` : '<span style="color:var(--success);font-size:0.75rem;">Você</span>'}
            </div>
        `;
    }).join('');
}

function sendPvpChallenge(targetId, targetName, mode) {
    const team = playerTeam || [];
    if (team.length === 0) {
        alert('Você precisa ter pelo menos 1 Pokémon no time!');
        return;
    }
    let betMoney = 0;
    let betItems = [];
    if (mode === 'official') {
        const bet = prompt('Quanto quer apostar em ₽? (0 para nenhuma aposta)');
        if (bet === null) return;
        betMoney = parseInt(bet) || 0;
        if (betMoney > (TRAINER_DATA.money || 0)) {
            alert(`Você só tem ₽${TRAINER_DATA.money}!`);
            return;
        }
    }
    socket.emit('pvp_challenge', { target_id: targetId, mode, bet_money: betMoney, bet_items: betItems });
    addPvpLog(`⚔️ Desafio ${mode === 'official' ? 'Oficial' : 'de Rua'} enviado para ${targetName}!${betMoney > 0 ? ` Aposta: ₽${betMoney}` : ''}`);
}

// Receive challenge
socket.on('pvp_challenge_received', (data) => {
    const container = document.getElementById('pvp-challenges');
    const emptyState = container.querySelector('.empty-state');
    if (emptyState) emptyState.remove();
    
    const modeLabel = data.mode === 'official' ? '⚔️ Oficial' : '🥊 Rua';
    container.innerHTML += `
        <div class="pvp-challenge-card" id="challenge-${data.challenger_id}">
            <div class="pvp-challenge-info">
                <strong>${modeLabel} — ${data.challenger_name}</strong> (Nv.${data.challenger_level}) te desafiou!
                ${data.bet_money > 0 ? `<span style="color:var(--accent);font-size:0.8rem;">Aposta: ₽${data.bet_money}</span>` : ''}
            </div>
            <div class="pvp-challenge-actions">
                <button class="btn btn-sm btn-success" onclick="acceptPvpChallenge('${data.challenger_id}', '${data.challenger_name}', '${data.mode}', ${data.bet_money})">✓ Aceitar</button>
                <button class="btn btn-sm btn-danger" onclick="declinePvpChallenge('${data.challenger_id}')">✕ Recusar</button>
            </div>
        </div>
    `;
    playNotificationSound();
});

function acceptPvpChallenge(challengerId, challengerName, mode, betMoney) {
    if (mode === 'official' && betMoney > 0) {
        if ((TRAINER_DATA.money || 0) < betMoney) {
            alert(`Você precisa de ₽${betMoney} para aceitar este desafio!`);
            return;
        }
    }
    socket.emit('pvp_accept', { challenger_id: challengerId, challenger_name: challengerName, mode, bet_money: betMoney });
    document.getElementById(`challenge-${challengerId}`)?.remove();
}

function declinePvpChallenge(challengerId) {
    socket.emit('pvp_decline', { challenger_id: challengerId });
    document.getElementById(`challenge-${challengerId}`)?.remove();
}

socket.on('pvp_challenge_declined', (data) => {
    addPvpLog(`❌ ${data.decliner_name} recusou seu desafio.`);
});

// ============================================
// PVP BATTLE - SELECTION PHASE
// ============================================
socket.on('pvp_battle_created', (data) => {
    window.pvpState.battleId = data.battle_id;
    window.pvpState.youAre = data.you_are;
    
    const area = document.getElementById('pvp-battle-area');
    const content = document.getElementById('pvp-battle-content');
    area.classList.remove('hidden');
    
    const modeLabel = data.mode === 'official' ? '⚔️ Batalha Oficial' : '🥊 Batalha de Rua';
    const team = data.your_team || [];
    
    content.innerHTML = `
        <div style="text-align:center;padding:1rem;">
            <h3>${modeLabel} vs ${data.opponent_name}</h3>
            <p style="color:var(--warning);margin:1rem 0;">🔒 Seleção Cega — Escolha seu primeiro Pokémon. Seu oponente não verá sua escolha até ambos confirmarem.</p>
            <div class="pvp-selection-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:0.75rem;margin:1rem 0;">
                ${team.map((p, i) => `
                    <div class="pvp-select-card" onclick="pvpSelectPokemon(${i})" id="pvp-select-${i}" 
                         style="background:var(--darker);border:2px solid var(--card-border);border-radius:var(--radius);padding:0.75rem;text-align:center;cursor:pointer;transition:all 0.2s;">
                        <img src="${getPokemonSpriteUrl(p.number || 0, p.is_shiny)}" width="48" height="48" style="image-rendering:pixelated;">
                        <div style="font-weight:bold;">${p.nickname || p.name}</div>
                        <div style="font-size:0.8rem;color:var(--text-muted);">Nv.${p.level} | HP:${p.currentHp || p.maxHp}/${p.maxHp}</div>
                        <div class="type-badges" style="justify-content:center;">${formatTypes(p.types || [])}</div>
                    </div>
                `).join('')}
            </div>
            <button class="btn btn-primary btn-lg" id="pvp-confirm-btn" onclick="pvpConfirmSelection()" disabled>
                Confirmar Pokémon Selecionado
            </button>
        </div>
    `;
    
    // Switch to PVP tab
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelector('[data-tab="pvp"]').classList.add('active');
    document.getElementById('tab-pvp').classList.add('active');
});

window._pvpSelectedIdx = null;

function pvpSelectPokemon(idx) {
    // Deselect previous
    document.querySelectorAll('.pvp-select-card').forEach(c => c.style.borderColor = 'var(--card-border)');
    // Select this one
    document.getElementById(`pvp-select-${idx}`).style.borderColor = 'var(--accent)';
    window._pvpSelectedIdx = idx;
    document.getElementById('pvp-confirm-btn').disabled = false;
}

function pvpConfirmSelection() {
    if (window._pvpSelectedIdx === null) return;
    socket.emit('pvp_select_pokemon', {
        battle_id: window.pvpState.battleId,
        pokemon_idx: window._pvpSelectedIdx
    });
    document.getElementById('pvp-battle-content').innerHTML = `
        <div style="text-align:center;padding:2rem;">
            <h3>⏳ Aguardando oponente escolher...</h3>
            <p style="color:var(--text-muted);">Seu Pokémon foi selecionado. A batalha começará assim que o oponente confirmar.</p>
        </div>
    `;
}

socket.on('pvp_waiting', (data) => {
    // Already handled by pvpConfirmSelection
});

// ============================================
// PVP BATTLE - BATTLE PHASE (Real-time state updates)
// ============================================

// ── PVP Turn Countdown ──────────────────────────────────────
let _pvpTimerInterval = null;
const PVP_TURN_LIMIT  = 30;   // segundos para escolher a ação no PvP
let _pvpTimerSeconds  = PVP_TURN_LIMIT;

function startPvpTimer() {
    clearPvpTimer();
    _pvpTimerSeconds = PVP_TURN_LIMIT;
    _pvpTimerInterval = setInterval(() => {
        _pvpTimerSeconds--;
        const el = document.getElementById('pvp-turn-timer');
        if (!el) { clearPvpTimer(); return; }

        el.textContent = _pvpTimerSeconds;

        // Colour progression (proporcional ao limite: 50% verde, 25% amarelo)
        el.classList.remove('timer-green', 'timer-yellow', 'timer-red', 'timer-panic');
        if (_pvpTimerSeconds > PVP_TURN_LIMIT / 2)       el.classList.add('timer-green');
        else if (_pvpTimerSeconds > PVP_TURN_LIMIT / 4)  el.classList.add('timer-yellow');
        else                                             el.classList.add('timer-red');

        // Panic effect in last 5 s
        if (_pvpTimerSeconds <= 5) el.classList.add('timer-panic');

        if (_pvpTimerSeconds <= 0) {
            clearPvpTimer();
            pvpPassTurn(); // auto-pass when time runs out
        }
    }, 1000);
}

function clearPvpTimer() {
    if (_pvpTimerInterval) { clearInterval(_pvpTimerInterval); _pvpTimerInterval = null; }
}
// ────────────────────────────────────────────────────────────

function renderPvpBattle(state) {
    const content = document.getElementById('pvp-battle-content');
    if (!content) return;
    
    const isMyTurn = state.turn === state.you_are;
    const myTeam = state.your_team || [];
    const myActive = myTeam[state.your_active_idx] || {};
    const opponent = state.opponent_active || {};
    // Troca obrigatória: meu ativo desmaiou e tenho reserva viva.
    // Vem do servidor (state.must_switch); fallback client-side por segurança.
    const _hp = (p) => (p && typeof p.currentHp === 'number') ? p.currentHp : (p?.maxHp ?? 1);
    const mustSwitch = (state.phase !== 'finished') && (state.must_switch ||
        (_hp(myActive) <= 0 && myTeam.some((p, i) => i !== state.your_active_idx && _hp(p) > 0)));
    const canAct = isMyTurn && !mustSwitch;
    const myHpPct = myActive.maxHp ? (myActive.currentHp / myActive.maxHp * 100) : 100;
    const oppHpPct = opponent.maxHp ? (opponent.currentHp / opponent.maxHp * 100) : 100;
    
    // Build moves
    const moves = myActive.moves || [];
    
    content.innerHTML = `
        <div class="battle-field-full">
            <!-- Opponent Side -->
            <div class="battle-side-full enemy-side">
                <h3>🔴 Oponente</h3>
                <div class="battle-pokemon-full">
                    <img src="${getPokemonSpriteUrl(opponent.number || 0, opponent.is_shiny)}" class="battle-sprite${opponent.is_shiny ? ' sprite-shiny' : ''}" id="pvp-opp-sprite">
                    <h4>${opponent.nickname || opponent.name || '???'} Nv.${opponent.level || '?'}
                        </h4>
                    <div class="type-badges" style="justify-content:center;">${formatTypes(opponent.types || [])}</div>
                    <div class="hp-bar-container" id="pvp-opp-hpbar">
                        <div class="hp-bar enemy-hp ${hpBarClass(opponent.currentHp, opponent.maxHp)}" style="width:${oppHpPct}%"></div>
                    </div>
                    <span class="hp-text">${opponent.currentHp || '?'}/${opponent.maxHp || '?'} HP</span>
                    <div style="text-align:center;">${renderStageBadges(opponent.stat_stages)}</div>
                    <div class="battle-stats-mini">
                        <span>SPE: ${opponent.stats?.SPE ?? '?'}</span>
                        <span>🛡️ Resistência: d20 + Def/10 + Nv/10</span>
                    </div>
                    ${opponent.stats ? `<div class="mini-stats" style="justify-content:center;margin-top:0.3rem;">${Object.entries(opponent.stats).map(([k,v]) => `<span>${k}:${v}</span>`).join('')}</div>` : ''}
                </div>
                <p style="text-align:center;font-size:0.8rem;color:var(--text-muted);margin-top:0.5rem;">Pokémon restantes: ${state.opponent_alive_count || '?'}</p>
            </div>
            
            <!-- VS -->
            <div class="battle-vs">${isMyTurn ? '⚡' : '⏳'}</div>
            
            <!-- Your Side -->
            <div class="battle-side-full player-side">
                <h3>🟢 Seu Pokémon</h3>
                <div class="battle-pokemon-full">
                    <img src="${getPokemonSpriteUrl(myActive.number || 0, myActive.is_shiny)}" class="battle-sprite${myActive.is_shiny ? ' sprite-shiny' : ''}" id="pvp-my-sprite">
                    <h4>${myActive.nickname || myActive.name || '???'} Nv.${myActive.level || '?'}</h4>
                    <div class="type-badges" style="justify-content:center;">${formatTypes(myActive.types || [])}</div>
                    ${state.your_status ? `<div class="status-badge status-${state.your_status.condition}">${getStatusIcon(state.your_status.condition)} ${state.your_status.condition.toUpperCase()}</div>` : ''}
                    <div class="hp-bar-container" id="pvp-my-hpbar">
                        <div class="hp-bar player-hp ${hpBarClass(myActive.currentHp, myActive.maxHp)}" style="width:${myHpPct}%"></div>
                    </div>
                    <span class="hp-text">${myActive.currentHp || 0}/${myActive.maxHp || 0} HP</span>
                    <div style="text-align:center;">${renderStageBadges(state.your_stat_stages)}</div>
                    <div class="battle-stats-mini">
                        <span>SPE: ${myActive.stats?.SPE ?? '?'}</span>
                        <span>🛡️ Resistência: d20 + Def/10 + Nv/10</span>
                    </div>
                </div>
            </div>
        </div>
        
        <!-- Turn Indicator + Countdown -->
        <div style="text-align:center;margin:0.75rem 0;">
            <span class="turn-indicator" style="font-size:1rem;padding:0.5rem 1.5rem;">
                ${mustSwitch ? '😵 Seu Pokémon desmaiou — escolha o próximo!'
                    : (isMyTurn ? '🟢 SEU TURNO — Escolha uma ação!' : '🔴 Turno do Oponente — Aguarde...')}
                ${canAct ? `<span id="pvp-turn-timer" class="timer-green">${PVP_TURN_LIMIT}</span>` : ''}
            </span>
            <span style="display:block;margin-top:0.3rem;font-size:0.8rem;color:var(--text-muted);">Round ${state.round || 1}</span>
        </div>

        <!-- Actions (only if my turn and not forced-switch) -->
        <div style="text-align:center;margin:1rem 0;">
            <h4 style="color:var(--accent);margin-bottom:0.5rem;">Moves:</h4>
            <div class="battle-moves-list" style="justify-content:center;gap:0.5rem;">
                ${moves.map(m => {
                    // v3: cooldown vem no estado do servidor (poke._v3.cooldowns)
                    const _cd = (myActive._v3?.cooldowns || {})[m.toLowerCase()] || 0;
                    if (_cd > 0) {
                        return `<span class="move-btn" style="opacity:0.45;cursor:not-allowed;"
                              title="Em cooldown: ${_cd} rodada(s)">⏳ ${m} (${_cd})</span>`;
                    }
                    return `<span class="move-btn selectable-move" style="${canAct ? '' : 'opacity:0.4;pointer-events:none;'}"
                          onclick="pvpUseMove('${m.replace(/'/g, "\\'")}')">
                        ${m}
                    </span>`;
                }).join('')}
            </div>
        </div>
        
        <!-- Dice + Extra actions -->
        <div class="dice-section" style="margin:1rem 0;">
            <div class="dice-buttons">
                <button class="btn btn-dice" onclick="pvpRollDice(20)">d20</button>
                <button class="btn btn-dice" onclick="pvpRollDice(6)">d6</button>
                <button class="btn btn-dice" onclick="pvpRollDice(8)">d8</button>
                <button class="btn btn-dice" onclick="pvpRollDice(10)">d10</button>
                <button class="btn btn-dice" onclick="pvpRollDice(12)">d12</button>
            </div>
            <div id="pvp-dice-result" style="min-height:30px;margin-top:0.3rem;"></div>
        </div>
        
        <!-- Battle Log -->
        <div class="battle-log-full" id="pvp-battle-log" style="max-height:150px;">
            ${(state.log || []).map(l => renderPvpLogEntry(l, state.you_are)).join('')}
        </div>
        
        <!-- Action buttons -->
        <div class="battle-end-actions" style="margin-top:1rem;">
            ${mustSwitch
                ? `<button class="btn btn-primary btn-lg" style="animation:pulse-border 1.2s infinite;" onclick="pvpSwitchPokemon()">🔄 Trocar Pokémon (obrigatório)</button>`
                : `${isMyTurn ? `<button class="btn btn-secondary" onclick="pvpSwitchPokemon()">🔄 Trocar Pokémon</button>` : ''}
                   ${isMyTurn ? `<button class="btn btn-secondary" onclick="pvpPassTurn()">⏭️ Passar Turno</button>` : ''}`}
            <button class="btn btn-danger" onclick="pvpForfeit()">🏳️ Desistir</button>
        </div>
    `;

    // Scroll log to bottom
    const log = document.getElementById('pvp-battle-log');
    if (log) log.scrollTop = log.scrollHeight;

    // Manage countdown — sem timer durante troca obrigatória
    if (canAct) {
        startPvpTimer();
    } else {
        clearPvpTimer();
    }
}

function renderPvpLogEntry(entry, youAre) {
    if (entry.type === 'initiative') {
        return `<p>🎲 Iniciativa — P1: ${entry.player1_roll} | P2: ${entry.player2_roll} → ${entry.first === youAre ? 'Você' : 'Oponente'} começa!</p>`;
    }
    if (entry.type === 'attack') {
        const who = entry.attacker === youAre ? '🟢 Você' : '🔴 Oponente';
        return `<p>${who} usou <strong>${entry.move}</strong> → ${entry.damage} dano! ${entry.message || ''}</p>`;
    }
    if (entry.type === 'faint') {
        const who = entry.player === youAre ? '😵 Seu Pokémon' : '💀 Pokémon do oponente';
        return `<p><strong>${who} desmaiou!${entry.permadeath ? ' 💀 MORTE PERMANENTE!' : ''}</strong></p>`;
    }
    if (entry.type === 'status_move') {
        return `<p>🌀 ${entry.message || 'Move de status usado!'}</p>`;
    }
    if (entry.type === 'status_applied') {
        // servidor grava a condição em entry.status.condition (dict)
        const cond = entry.status?.condition || entry.condition || '';
        const who = entry.player === youAre ? 'Seu Pokémon' : 'Pokémon do oponente';
        return `<p>${getStatusIcon(cond)} <strong>${who}</strong> foi afetado por <strong>${cond}</strong>!</p>`;
    }
    if (entry.type === 'status_damage') {
        const cond = entry.status?.condition || entry.condition || '';
        const who = entry.player === youAre ? 'Seu Pokémon' : 'Pokémon do oponente';
        return `<p>${getStatusIcon(cond)} <strong>${who}</strong> sofreu ${entry.damage} de dano por ${cond}.</p>`;
    }
    if (entry.type === 'ability' || entry.type === 'info') {
        return `<p>✨ <em>${entry.message}</em></p>`;
    }
    return '';
}

async function pvpUseMove(moveName) {
    const state = window.pvpState.battleData;
    if (!state || state.turn !== state.you_are) { alert('Não é seu turno!'); return; }

    const myActive = state.your_team[state.your_active_idx] || {};
    const stats = myActive.stats || {};
    const level = myActive.level || 1;

    // Get move data from cache
    const m = MOVES_CACHE[moveName] || {};
    const moveType = (typeof m.type === 'string' ? m.type : String(m.type || '')).toLowerCase();

    // Move de STATUS: sem cálculo de dano no cliente — o servidor processa o
    // efeito (save vs CD). Envia só o nome; o servidor faz o resto.
    if (m.category === 'status' || !m.baseDamage) {
        clearPvpTimer();
        socket.emit('pvp_attack', {
            battle_id: window.pvpState.battleId,
            move_name: moveName
        });
        return;
    }

    // v3: cooldown local (o servidor também valida e recusa sem gastar o
    // turno) — a menos que TUDO esteja em recarga: aí a ação passa ao
    // servidor, que converte em rodada de fôlego
    const _pvpCd = (myActive._v3?.cooldowns || {})[moveName.toLowerCase()] || 0;
    if (_pvpCd > 0 && !_allMovesOnCooldown(myActive.moves, myActive._v3?.cooldowns)) {
        alert(`⏳ ${moveName} em cooldown (${_pvpCd} rodada(s)) — escolha outro golpe.`);
        return;
    }

    // v3: o SERVIDOR rola d100/dados/resistência — o cliente só declara o golpe.
    // (Toda a matemática D&D antiga que vivia aqui foi aposentada.)
    try { playSound && playSound('dice'); } catch(e) {}
    clearPvpTimer();
    socket.emit('pvp_attack', {
        battle_id: window.pvpState.battleId,
        move_name: moveName
    });
}

// v3: posturas aposentadas — a Resistência (d20 do defensor a cada golpe)
// é a agência defensiva. Mantida como no-op p/ compatibilidade de handlers.
function pvpCycleDefense() {}

function pvpRollDice(sides) {
    const result = Math.floor(Math.random() * sides) + 1;
    document.getElementById('pvp-dice-result').innerHTML = `<span class="dice-value">d${sides}: ${result}</span>${result === 20 ? ' 💥' : ''}${result === 1 ? ' 💨' : ''}`;
}

function pvpSwitchPokemon() {
    const state = window.pvpState.battleData;
    if (!state) return;
    
    const team = state.your_team || [];
    const used = state.your_used_pokemon || [];
    const mode = state.mode;
    
    let html = '<h3>🔄 Escolha um Pokémon</h3>';
    if (mode === 'official' || mode === 'tournament') {
        html += '<p style="color:var(--warning);font-size:0.8rem;">⚠️ Modo Oficial: Pokémon trocado voluntariamente fica bloqueado para esta batalha.</p>';
    }

    // Carrossel com sprites — o time do PvP vem do ESTADO da batalha (snapshot
    // do servidor), não do playerTeam
    const cards = team.map((p, i) => {
        const isCurrent = i === state.your_active_idx;
        // fallback p/ maxHp: pokémon sem currentHp definido NÃO está desmaiado
        const hp = (p.currentHp !== undefined && p.currentHp !== null) ? p.currentHp : (p.maxHp || 20);
        const isFainted = hp <= 0;
        const isBlocked = (mode === 'official' || mode === 'tournament') && used.includes(i) && !isCurrent;
        const disobeys = !pokeObeys(p);   // ☠️ acima do teto de obediência
        const cls = isCurrent ? 'current' : (isFainted || isBlocked || disobeys) ? 'disabled' : '';
        return {
            number: p.number, is_shiny: p.is_shiny,
            name: p.nickname || p.name, level: p.level,
            hp: hp, maxHp: p.maxHp || 20, cls: cls,
            tag: isCurrent ? '(ativo)' : isFainted ? '(desmaiado)'
                : isBlocked ? '(bloqueado)' : disobeys ? '☠️ não obedece' : '',
            onclick: cls ? '' : `pvpConfirmSwitch(${i})`,
        };
    });
    html += pokeCarouselHtml(cards);

    // Show in a modal-like overlay in the battle area
    const area = document.getElementById('pvp-battle-content');
    area.innerHTML = html + `<button class="btn btn-secondary" style="margin-top:1rem;" onclick="renderPvpBattle(window.pvpState.battleData)">Cancelar</button>`;
    pokeCarouselFx(area);
}

function pvpConfirmSwitch(idx) {
    clearPvpTimer();
    socket.emit('pvp_switch', {
        battle_id: window.pvpState.battleId,
        pokemon_idx: idx
    });
}

function pvpPassTurn() {
    clearPvpTimer();
    socket.emit('pvp_pass_turn', { battle_id: window.pvpState.battleId });
}

function pvpForfeit() {
    if (!confirm('Desistir desta batalha? Você perderá automaticamente.')) return;
    socket.emit('pvp_forfeit', { battle_id: window.pvpState.battleId });
}

// Must switch (pokemon fainted)
socket.on('pvp_must_switch', (data) => {
    alert('😵 Seu Pokémon desmaiou! Escolha o próximo.');
    pvpSwitchPokemon();
});

// Permanent death in PVP
socket.on('pvp_pokemon_death', (data) => {
    const name = data.pokemon_name || '???';
    addPvpLog(`💀 ${name} atingiu -30 HP e morreu permanentemente!`);
    // Remove from local team display
    const idx = playerTeam.findIndex(p => (p.nickname || p.name) === name);
    if (idx >= 0) {
        playerTeam.splice(idx, 1);
        refreshTeamDisplay();
    }
    setTimeout(() => alert(`💀 ${name} morreu permanentemente e foi removido do seu time para sempre.`), 500);
});

// Battle ended
socket.on('pvp_battle_ended', (data) => {
    clearPvpTimer();
    const content = document.getElementById('pvp-battle-content');
    const isWinner = data.winner === window.pvpState.youAre;
    
    let rewardsHtml = '';
    if (isWinner && data.rewards) {
        rewardsHtml = '<div style="margin-top:1rem;background:var(--darker);padding:1rem;border-radius:var(--radius);">';
        rewardsHtml += '<h4 style="color:var(--accent);">💰 Recompensas:</h4>';
        if (data.rewards.money > 0) rewardsHtml += `<p>₽${data.rewards.money}</p>`;
        if (data.rewards.items && data.rewards.items.length > 0) {
            rewardsHtml += data.rewards.items.map(i => `<p>📦 ${i.qty}x ${i.name}</p>`).join('');
        }
        rewardsHtml += '</div>';
    } else if (!isWinner && data.lost) {
        rewardsHtml = '<div style="margin-top:1rem;background:var(--darker);padding:1rem;border-radius:var(--radius);border:1px solid var(--danger);">';
        rewardsHtml += '<h4 style="color:var(--danger);">💸 Perdas:</h4>';
        if (data.lost.money > 0) rewardsHtml += `<p>-₽${data.lost.money}</p>`;
        if (data.lost.items && data.lost.items.length > 0) {
            rewardsHtml += data.lost.items.map(i => `<p>📦 -${i.qty}x ${i.name}</p>`).join('');
        }
        rewardsHtml += '</div>';
    }
    
    if (content) {
        content.innerHTML = `
            <div style="text-align:center;padding:2rem;">
                <h2 style="color:${isWinner ? 'var(--success)' : 'var(--danger)'};">${isWinner ? '🏆 VITÓRIA!' : '💀 DERROTA'}</h2>
                <p>${isWinner ? `Você venceu ${data.loser_name}!` : `${data.winner_name} venceu.`}</p>
                <p style="color:var(--text-muted);">Modo: ${data.mode === 'official' ? '⚔️ Oficial' : '🥊 Rua'}</p>
                ${rewardsHtml}
                <button class="btn btn-primary" style="margin-top:1.5rem;" onclick="closePvpBattle()">Fechar</button>
            </div>
        `;
    }
    
    window.pvpState.battleId = null;
    window.pvpState.battleData = null;
});

socket.on('pvp_error', (data) => {
    alert('PVP Erro: ' + data.message);
});

function closePvpBattle() {
    document.getElementById('pvp-battle-area')?.classList.add('hidden');
    document.getElementById('pvp-battle-content').innerHTML = '';
}

function addPvpLog(msg) {
    const container = document.getElementById('pvp-challenges');
    if (!container) return;
    const p = document.createElement('p');
    p.style.cssText = 'color:var(--text-muted);font-size:0.85rem;margin-top:0.3rem;';
    p.innerHTML = msg;
    container.appendChild(p);
}

// Load moves for PVP on battle start
socket.on('pvp_battle_state', async (state) => {
    // Ensure moves are cached
    const myActive = (state.your_team || [])[state.your_active_idx];
    if (myActive && myActive.moves) {
        await loadMovesData(myActive.moves);
    }

    // FX: renderiza PRIMEIRO e anima o DOM novo depois — animar antes do
    // re-render matava o efeito no mesmo frame (o innerHTML substituía tudo).
    const prev = window.pvpState.battleData;
    window.pvpState.battleData = state;
    renderPvpBattle(state);

    if (prev && state.phase === 'battle') {
        const prevOpp = prev.opponent_active || {};
        const curOpp  = state.opponent_active || {};
        const prevMyActive = (prev.your_team || [])[prev.your_active_idx] || {};
        const curMyActive  = (state.your_team || [])[state.your_active_idx] || {};
        const _fxSide = (prevP, curP, sprId, barId) => {
            const el = document.getElementById(sprId);
            const fill = document.querySelector(`#${barId} .hp-bar`);
            // troca de Pokémon (mesmo lado, nome diferente): entrada "da bola"
            if (el && (prevP.name || '') !== (curP.name || '') && curP.name) {
                if (window.FX && FX.sendOut) FX.sendOut(el);
                return;
            }
            if (prevP.currentHp != null && curP.currentHp != null
                && curP.currentHp < prevP.currentHp) {
                const dmg = prevP.currentHp - curP.currentHp;
                if (window.FX && FX.hitShake) FX.hitShake(el, dmg >= (curP.maxHp || 99) * 0.25);
                else if (el) battleSpriteHit(el);
                if (window.FX && FX.hpHit && fill && curP.maxHp) {
                    FX.hpHit(fill, Math.max(0, prevP.currentHp / curP.maxHp * 100),
                                   Math.max(0, curP.currentHp / curP.maxHp * 100));
                }
                if (window.FX && FX.damagePop) FX.damagePop(el, `-${dmg}`, 'dmg');
                if (curP.currentHp <= 0) {
                    if (window.FX && FX.faintDrop) FX.faintDrop(el);
                    playSound('faint');
                } else playSound('hit');
            } else if (prevP.currentHp != null && curP.currentHp != null
                       && curP.currentHp > prevP.currentHp) {
                if (window.FX && FX.damagePop) FX.damagePop(el, `+${curP.currentHp - prevP.currentHp}`, 'heal');
            }
        };
        _fxSide(prevOpp, curOpp, 'pvp-opp-sprite', 'pvp-opp-hpbar');
        _fxSide(prevMyActive, curMyActive, 'pvp-my-sprite', 'pvp-my-hpbar');

        // Callouts + som de status a partir das entradas novas do log
        const prevLogLen = (prev.log || []).length;
        const newLog = (state.log || []).slice(prevLogLen);
        if (newLog.some(e => e.type === 'status_applied' || e.type === 'status_damage')) {
            playSound('status');
        }
        const _host = document.getElementById('pvp-battle-content');
        for (const e of newLog) {
            _maybeCallout(`${e.message || ''} ${e.log || ''}`, _host);
        }
    }
});


// ============================================
// TRANSFER SYSTEM (Money & Items)
// ============================================
window.transferItems = [];

// Load players for transfer dropdown
async function loadTransferTargets() {
    try {
        const resp = await fetch('/api/players');
        const players = await resp.json();
        const select = document.getElementById('transfer-target');
        if (!select) return;
        select.innerHTML = '<option value="">Selecionar jogador...</option>' + 
            players.map(p => `<option value="${p.id}">${p.name} (Nv.${p.level})</option>`).join('');
    } catch(e) {}
}

// Search items from player's own bag for transfer
document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('transfer-item-search');
    const resultsDiv = document.getElementById('transfer-item-results');
    if (!searchInput || !resultsDiv) return;
    
    searchInput.addEventListener('input', () => {
        const query = searchInput.value.toLowerCase().trim();
        if (query.length < 1) { resultsDiv.innerHTML = ''; return; }
        
        const bag = window.bagItems || [];
        const matches = bag.filter(i => i.name.toLowerCase().includes(query)).slice(0, 8);
        
        if (matches.length === 0) {
            resultsDiv.innerHTML = '<div class="autocomplete-item" style="color:var(--text-muted)">Nenhum item encontrado na bolsa</div>';
            return;
        }
        
        resultsDiv.innerHTML = matches.map(item => `
            <div class="autocomplete-item" onclick="selectTransferItem('${item.name.replace(/'/g, "\\'")}', '${item.file || ''}', ${item.qty})">
                ${item.file ? `<img src="/static/img/items/${item.file}" width="16" height="16" style="image-rendering:pixelated;vertical-align:middle;margin-right:0.4rem;">` : ''}
                ${item.name} (x${item.qty})
            </div>
        `).join('');
    });
    
    document.addEventListener('click', (e) => {
        if (!searchInput.contains(e.target) && !resultsDiv.contains(e.target)) {
            resultsDiv.innerHTML = '';
        }
    });
    
    // Load transfer targets when PVP tab opens
    const pvpTab = document.querySelector('[data-tab="pvp"]');
    if (pvpTab) {
        pvpTab.addEventListener('click', loadTransferTargets);
    }
});

function selectTransferItem(name, file, maxQty) {
    document.getElementById('transfer-item-search').value = name;
    document.getElementById('transfer-item-results').innerHTML = '';
    document.getElementById('transfer-item-qty').max = maxQty;
    window._transferSelectedFile = file;
}

function addTransferItem() {
    const name = document.getElementById('transfer-item-search').value.trim();
    const qty = parseInt(document.getElementById('transfer-item-qty').value) || 1;
    if (!name) return;
    
    // Validate against bag
    const bag = window.bagItems || [];
    const bagItem = bag.find(i => i.name.toLowerCase() === name.toLowerCase());
    if (!bagItem) { alert('Item não encontrado na sua bolsa!'); return; }
    if (qty > bagItem.qty) { alert(`Você só tem ${bagItem.qty}x ${name}`); return; }
    
    // Check if already in transfer list
    const existing = window.transferItems.find(i => i.name.toLowerCase() === name.toLowerCase());
    if (existing) {
        existing.qty += qty;
    } else {
        window.transferItems.push({ name, qty, file: window._transferSelectedFile || bagItem.file || '' });
    }
    
    document.getElementById('transfer-item-search').value = '';
    document.getElementById('transfer-item-qty').value = '1';
    renderTransferItems();
}

function renderTransferItems() {
    const container = document.getElementById('transfer-items-list');
    container.innerHTML = window.transferItems.map((item, idx) => `
        <span style="background:var(--darker);padding:0.2rem 0.5rem;border-radius:4px;font-size:0.8rem;display:inline-flex;align-items:center;gap:0.3rem;">
            ${item.file ? `<img src="/static/img/items/${item.file}" width="14" height="14" style="image-rendering:pixelated;">` : ''}
            ${item.qty}x ${item.name}
            <button onclick="removeTransferItem(${idx})" style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:0.7rem;">✕</button>
        </span>
    `).join('');
}

function removeTransferItem(idx) {
    window.transferItems.splice(idx, 1);
    renderTransferItems();
}

async function executeTransfer() {
    const targetId = document.getElementById('transfer-target').value;
    const money = parseInt(document.getElementById('transfer-money').value) || 0;
    const items = window.transferItems;
    
    if (!targetId) { alert('Selecione um jogador!'); return; }
    if (money <= 0 && items.length === 0) { alert('Selecione dinheiro ou itens para enviar!'); return; }
    
    // Confirm
    let confirmMsg = 'Confirmar transferência:\n';
    if (money > 0) confirmMsg += `💰 ₽${money}\n`;
    items.forEach(i => confirmMsg += `📦 ${i.qty}x ${i.name}\n`);
    if (!confirm(confirmMsg)) return;
    
    const statusDiv = document.getElementById('transfer-status');
    statusDiv.innerHTML = '<span style="color:var(--warning);">Processando...</span>';
    
    try {
        const resp = await fetch('/player/transfer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target_id: targetId, money, items })
        });
        const data = await resp.json();
        
        if (data.success) {
            statusDiv.innerHTML = `<span style="color:var(--success);">✅ ${data.message}</span>`;
            // Update local money display
            TRAINER_DATA.money = data.new_money;
            const moneyInput = document.getElementById('trainer-money');
            if (moneyInput) moneyInput.value = data.new_money;
            // Remove items from local bag
            items.forEach(sentItem => {
                const bagIdx = window.bagItems.findIndex(i => i.name.toLowerCase() === sentItem.name.toLowerCase());
                if (bagIdx >= 0) {
                    window.bagItems[bagIdx].qty -= sentItem.qty;
                    if (window.bagItems[bagIdx].qty <= 0) window.bagItems.splice(bagIdx, 1);
                }
            });
            renderBag();
            // Clear form
            window.transferItems = [];
            renderTransferItems();
            document.getElementById('transfer-money').value = '0';
        } else {
            statusDiv.innerHTML = `<span style="color:var(--danger);">❌ ${data.error}</span>`;
        }
    } catch(e) {
        statusDiv.innerHTML = `<span style="color:var(--danger);">❌ Erro de conexão</span>`;
    }
}

// Listen for incoming transfers
socket.on('transfer_received', (data) => {
    alert(`💸 Transferência recebida de ${data.from}!\n${data.message}`);
    // Refresh bag data
    if (data.money > 0) {
        TRAINER_DATA.money = (TRAINER_DATA.money || 0) + data.money;
        const moneyInput = document.getElementById('trainer-money');
        if (moneyInput) moneyInput.value = TRAINER_DATA.money;
    }
    if (data.items && data.items.length > 0) {
        data.items.forEach(item => {
            const existing = window.bagItems.find(i => i.name.toLowerCase() === item.name.toLowerCase());
            if (existing) {
                existing.qty += item.qty;
            } else {
                window.bagItems.push({ name: item.name, qty: item.qty, file: item.file || '' });
            }
        });
        renderBag();
    }
});


// ============================================
// TOURNAMENT NOTIFICATIONS (Player side)
// ============================================
window.playerTournament = null;

socket.on('tournament_bracket_update', (data) => {
    window.playerTournament = data;
    renderPlayerBracket(data);
    // Show panel and switch to PVP tab if not already there
    const panel = document.getElementById('tournament-panel');
    if (panel) panel.classList.remove('hidden');
    if (data.status === 'finished') {
        const first = data.results?.first;
        const second = data.results?.second;
        let msg = `🏆 Campeonato "${data.name}" finalizado!`;
        if (first) msg += `\n🥇 1º: ${first.name}`;
        if (second) msg += `\n🥈 2º: ${second.name}`;
        alert(msg);
    }
});

function renderPlayerBracket(t) {
    const container = document.getElementById('tournament-bracket-player');
    const nameEl = document.getElementById('tournament-panel-name');
    if (!container || !t) return;
    if (nameEl) nameEl.textContent = t.name || '';

    const myId = window.CURRENT_USER_ID;
    const roundNames = { 1: 'Rodada 1', 2: 'Quartas', 3: 'Semifinal', 4: 'Final' };

    const rounds = {};
    (t.bracket || []).forEach(m => {
        if (!rounds[m.round]) rounds[m.round] = [];
        rounds[m.round].push(m);
    });

    let html = '<div style="display:flex;gap:1.5rem;overflow-x:auto;padding:0.75rem 0;">';
    for (const [roundNum, matches] of Object.entries(rounds).sort((a, b) => a[0] - b[0])) {
        html += `<div style="min-width:200px;">`;
        html += `<h5 style="color:var(--accent);margin-bottom:0.5rem;">${roundNames[roundNum] || 'Rodada ' + roundNum}</h5>`;
        matches.forEach(match => {
            const p1 = match.player1;
            const p2 = match.player2;
            const p1Name = p1 ? p1.name : 'BYE';
            const p2Name = p2 ? p2.name : 'BYE';
            const p1Won = match.winner && p1 && match.winner === p1.id;
            const p2Won = match.winner && p2 && match.winner === p2.id;
            const myMatch = myId && ((p1 && p1.id === myId) || (p2 && p2.id === myId));
            const borderColor = myMatch ? 'var(--accent)' : (match.winner ? 'var(--success)' : 'var(--card-border)');
            html += `
                <div style="background:var(--darker);border:2px solid ${borderColor};border-radius:var(--radius);padding:0.4rem 0.6rem;margin-bottom:0.5rem;">
                    <div style="padding:0.15rem 0;${p1Won ? 'color:var(--success);font-weight:bold;' : ''}">
                        ${p1Won ? '🏆 ' : ''}${p1Name}
                    </div>
                    <div style="border-top:1px solid var(--card-border);margin:0.2rem 0;"></div>
                    <div style="padding:0.15rem 0;${p2Won ? 'color:var(--success);font-weight:bold;' : ''}">
                        ${p2Won ? '🏆 ' : ''}${p2Name}
                    </div>
                </div>`;
        });
        html += '</div>';
    }
    html += '</div>';

    if (t.status === 'finished' && t.results) {
        html += `<div style="text-align:center;padding:0.75rem;background:var(--card-bg);border:2px solid var(--accent);border-radius:var(--radius);margin-top:0.5rem;">
            <strong style="color:var(--accent);">🏆 Campeonato Finalizado!</strong>
            ${t.results.first ? `<div>🥇 ${t.results.first.name}</div>` : ''}
            ${t.results.second ? `<div>🥈 ${t.results.second.name}</div>` : ''}
        </div>`;
    }

    container.innerHTML = html;
}

// Load active tournament on page load
(async () => {
    try {
        const resp = await fetch('/api/tournament/active');
        const t = await resp.json();
        if (t && t.bracket) {
            window.playerTournament = t;
            const panel = document.getElementById('tournament-panel');
            if (panel) panel.classList.remove('hidden');
            renderPlayerBracket(t);
        }
    } catch(e) {}
})();

socket.on('tournament_prize', (data) => {
    let msg = `🏆 Parabéns! Você ficou em ${data.place === 'first' ? '1º' : data.place === 'second' ? '2º' : '3º'} lugar no ${data.tournament}!`;
    if (data.money > 0) msg += `\n💰 Prêmio: ₽${data.money}`;
    if (data.extra) msg += `\n🎁 Extra: ${data.extra}`;
    alert(msg);
    // Update local money
    TRAINER_DATA.money = (TRAINER_DATA.money || 0) + (data.money || 0);
    const moneyInput = document.getElementById('trainer-money');
    if (moneyInput) moneyInput.value = TRAINER_DATA.money;
});


// ============================================
// STATUS EFFECTS SYSTEM
// ============================================
window.statusEffectsData = null;
window.wildPokemonStatus = null;  // {condition: 'badly_poisoned', turns_active: 0}
window.playerPokemonStatus = null;
window._wildIsActing = false;
window._processingPlayerStatus = false;

// Load status effects data on page load
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const resp = await fetch('/api/status-effects');
        window.statusEffectsData = await resp.json();
    } catch(e) { window.statusEffectsData = {conditions: {}, move_effects: {}}; }
});

// ── Trapping moves ────────────────────────────────────────────────────────────
// Moves that trap the ENEMY (wild cannot flee/switch)
const TRAPPING_MOVES_PLAYER = new Set([
    'mean look', 'block', 'spider web', 'thousand waves', 'spirit shackle',
    'wrap', 'bind', 'clamp', 'fire spin', 'magma storm', 'sand tomb',
    'whirlpool', 'infestation', 'thunder cage', 'snap trap'
]);
// Moves that trap the PLAYER (player cannot switch)
const TRAPPING_MOVES_ENEMY = new Set([
    'mean look', 'block', 'spider web', 'thousand waves',
    'wrap', 'bind', 'clamp', 'fire spin', 'magma storm', 'sand tomb',
    'whirlpool', 'infestation', 'thunder cage', 'snap trap', 'octolock'
]);

// ── Ability checks (mirrors abilities.py logic client-side) ─────────────────
const ABILITY_IMMUNITIES_JS = {
    'levitate':       ['ground'],
    'flash fire':     ['fire'],
    'water absorb':   ['water'],
    'volt absorb':    ['electric'],
    'motor drive':    ['electric'],
    'sap sipper':     ['grass'],
    'storm drain':    ['water'],
    'lightning rod':  ['electric'],
    'dry skin':       ['water'],
    'earth eater':    ['ground'],
    'well-baked body':['fire'],
};
const ABILITY_ABSORB_HEAL_JS = new Set(['water absorb','volt absorb','dry skin','storm drain','lightning rod','earth eater','well-baked body']);
const ABILITY_ABSORB_BOOST_JS = {
    'flash fire':  {type:'fire',    boost:'fire_boost'},
    'motor drive': {type:'electric',boost:'SPE'},
    'sap sipper':  {type:'grass',   boost:'ATK'},
};
const ABILITY_RESISTANCES_JS = {
    'thick fat':     {fire:0.5, ice:0.5},
    'heatproof':     {fire:0.5},
    'water bubble':  {fire:0.5},
    'purifying salt':{ghost:0.5},
};

function checkAbilityVsMove(ability, moveTypeEn, damage, currentHp, maxHp) {
    const result = {modified_damage: damage, heal: 0, blocked: false, boost: null, message: ''};
    if (!ability || damage <= 0) return result;
    ability = ability.toLowerCase();

    const immuneTypes = ABILITY_IMMUNITIES_JS[ability] || [];
    if (immuneTypes.includes(moveTypeEn)) {
        result.modified_damage = 0;
        result.blocked = true;
        if (ABILITY_ABSORB_HEAL_JS.has(ability)) {
            result.heal = Math.max(1, Math.floor((maxHp || 20) / 4));
            result.message = `${ability} absorveu o golpe! +${result.heal} HP`;
        } else {
            const boostInfo = ABILITY_ABSORB_BOOST_JS[ability];
            if (boostInfo && boostInfo.type === moveTypeEn) {
                result.boost = boostInfo.boost;
                result.message = `${ability} absorveu o golpe! ${boostInfo.boost} ↑`;
            } else {
                result.message = `${ability} tornou ${moveTypeEn} ineficaz!`;
            }
        }
        return result;
    }

    const resists = ABILITY_RESISTANCES_JS[ability] || {};
    if (resists[moveTypeEn] !== undefined) {
        result.modified_damage = Math.max(1, Math.floor(damage * resists[moveTypeEn]));
        result.message = `${ability} reduziu o dano (${moveTypeEn})!`;
    }

    // Sturdy: survive KO at full HP
    if (ability === 'sturdy' && currentHp >= maxHp && result.modified_damage >= currentHp) {
        result.modified_damage = currentHp - 1;
        result.message = 'Sturdy! Sobreviveu com 1 HP!';
    }

    return result;
}

// Handle ability_triggered event from server (e.g. NPC attack blocked by player ability)
socket.on('ability_triggered', (data) => {
    if (data.message) addBattleLog(`🛡️ <strong>Habilidade</strong>: ${data.message}`);
    if (data.heal) {
        const poke = playerTeam[0];
        if (poke) {
            poke.currentHp = Math.min(poke.maxHp, (poke.currentHp || 0) + data.heal);
            refreshTeamDisplay();
        }
    }
});

async function checkMoveStatusEffect(moveName, attackRoll, damage) {
    // Check if a move inflicts status after hitting.
    try {
        const resp = await fetch('/api/check-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'check_hit', move_name: moveName, attack_roll: attackRoll, damage })
        });
        const data = await resp.json();
        if (data.inflicted) {
            window.wildPokemonStatus = { condition: data.status, turns_active: 0 };
            window._lastStatusInflicted = data.status;
            addBattleLog(`${data.icon} <strong>${data.name}!</strong> O Pokémon selvagem ficou ${data.name.toLowerCase()}! (${data.description})`);
            updateStatusDisplay();
        }
    } catch(e) {}
}

async function processPlayerTurnStart() {
    // Always reset first so stale damage never leaks into next action.
    window._playerPreTurnStatusDamage = 0;
    if (!window.playerPokemonStatus) return true;
    
    try {
        const resp = await fetch('/api/check-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'turn_start',
                pokemon_status: window.playerPokemonStatus,
                max_hp: window.currentBattleData?.playerPokemon?.maxHp || 20,
                ability: window.currentBattleData?.playerPokemon?.ability?.name || window.currentBattleData?.playerPokemon?.ability || ''
            })
        });
        const data = await resp.json();
        
        data.messages.forEach(msg => addBattleLog(msg));
        
        if (data.ability_messages?.length) {
            data.ability_messages.forEach(m => addBattleLog(`✨ <em>${m}</em>`));
        }
        const playerPoke = window.currentBattleData?.playerPokemon;
        const maxHp = playerPoke?.maxHp || 20;
        const curHp = playerPoke?.currentHp ?? maxHp;

        if (data.damage > 0) {
            window._playerPreTurnStatusDamage = data.damage;
            const newHp = Math.max(-30, curHp - data.damage);
            if (playerPoke) playerPoke.currentHp = newHp;
            const hpEl = document.getElementById('battle-player-hp-text-full');
            if (hpEl) hpEl.textContent = `${Math.max(0,newHp)}/${maxHp} HP`;
            setHpBar('battle-player-hp-bar-full', newHp, maxHp);
            battleSpriteHit('battle-player-sprite');
            hpBarShake(document.querySelector('.player-side .hp-bar-container'));
            playSound('status');
        } else if (data.damage < 0) {
            const healAmt = Math.abs(data.damage);
            const newHp = Math.min(maxHp, curHp + healAmt);
            if (playerPoke) playerPoke.currentHp = newHp;
            const hpEl = document.getElementById('battle-player-hp-text-full');
            if (hpEl) hpEl.textContent = `${newHp}/${maxHp} HP`;
            setHpBar('battle-player-hp-bar-full', newHp, maxHp);
        }

        if (data.turns_active && window.playerPokemonStatus) window.playerPokemonStatus.turns_active = data.turns_active;
        if (data.status_removed) {
            window.playerPokemonStatus = null;
            updateStatusDisplay();
            socket.emit('status_resolved', { target: 'player' });
        }

        return data.can_act;
    } catch(e) { return true; }
}

async function processWildTurnStart() {
    // Process status effects at start of wild turn.
    if (!window.wildPokemonStatus) return true;
    
    try {
        const resp = await fetch('/api/check-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'turn_start',
                pokemon_status: window.wildPokemonStatus,
                max_hp: window.currentBattleData?.enemy?.hp || 20
            })
        });
        const data = await resp.json();
        
        data.messages.forEach(msg => addBattleLog(msg));
        
        if (data.damage > 0) {
            // Apply status damage locally to the PLAYER's HP bar
            const hpEl = document.getElementById('battle-player-hp-text-full');
            if (hpEl) {
                const match = hpEl.textContent.match(/(\d+)\s*\/\s*(\d+)/);
                if (match) {
                    const newHp = Math.max(0, parseInt(match[1]) - data.damage);
                    const maxHp = parseInt(match[2]);
                    hpEl.textContent = `${newHp}/${maxHp} HP`;
                    setHpBar('battle-player-hp-bar-full', newHp, maxHp);
                    // Keep in-memory HP in sync
                    if (window.currentBattleData?.playerPokemon) {
                        window.currentBattleData.playerPokemon.currentHp = newHp;
                        const ap = window.currentBattleData.playerPokemon;
                        const idx = playerTeam.findIndex(p => (p.nickname||p.name)===(ap.nickname||ap.name) && p.level===ap.level);
                        if (idx >= 0) playerTeam[idx].currentHp = newHp;
                    }
                }
            }
        }
        
        if (data.turns_active) window.wildPokemonStatus.turns_active = data.turns_active;
        if (data.status_removed) {
            window.wildPokemonStatus = null;
            updateStatusDisplay();
        }

        return data.can_act;
    } catch(e) { return true; }
}

const _STATUS_FALLBACK = {
    'badly_poisoned': { icon: '☠️', name: 'Envenenado', color: '#7030a0' },
    'queimado':       { icon: '🔥', name: 'Queimado',   color: '#f08030' },
    'paralisado':     { icon: '⚡', name: 'Paralisado', color: '#f8d030' },
    'dormindo':       { icon: '💤', name: 'Dormindo',   color: '#6890f0' },
    'congelado':      { icon: '🧊', name: 'Congelado',  color: '#98d8d8' },
    'confuso':        { icon: '💫', name: 'Confuso',    color: '#f85888' },
    'atordoado':      { icon: '⭐', name: 'Atordoado',  color: '#705898' },
};
function _getStatusCond(key) {
    return window.statusEffectsData?.conditions?.[key] || _STATUS_FALLBACK[key] || null;
}

function updateStatusDisplay() {
    // Show status icons near HP bars
    const enemyHpEl = document.getElementById('battle-enemy-hp-text-full');
    const playerHpEl = document.getElementById('battle-player-hp-text-full');

    // Remove old badges
    document.querySelectorAll('.status-badge-display').forEach(el => el.remove());

    if (window.wildPokemonStatus) {
        const cond = _getStatusCond(window.wildPokemonStatus.condition);
        if (enemyHpEl) {
            const badge = document.createElement('span');
            badge.className = 'status-badge-display';
            badge.style.cssText = `display:inline-block;background:${cond?.color||'#7030a0'};color:white;padding:0.1rem 0.4rem;border-radius:4px;font-size:0.7rem;margin-left:0.5rem;`;
            badge.textContent = cond ? `${cond.icon} ${cond.name}` : window.wildPokemonStatus.condition;
            enemyHpEl.parentElement.appendChild(badge);
        }
    }

    if (window.playerPokemonStatus) {
        const cond = _getStatusCond(window.playerPokemonStatus.condition);
        if (playerHpEl) {
            const badge = document.createElement('span');
            badge.className = 'status-badge-display';
            badge.style.cssText = `display:inline-block;background:${cond?.color||'#7030a0'};color:white;padding:0.1rem 0.4rem;border-radius:4px;font-size:0.7rem;margin-left:0.5rem;`;
            badge.textContent = cond ? `${cond.icon} ${cond.name}` : window.playerPokemonStatus.condition;
            playerHpEl.parentElement.appendChild(badge);
        }
    }
}

// Hook into turn change to process status effects
const _originalUpdateTurnUI = updateTurnUI;
updateTurnUI = async function() {
    _originalUpdateTurnUI();
    // Process PLAYER's status effects at the START of PLAYER's turn (before player acts)
    if (window.currentTurn === 'player' && window.playerPokemonStatus && !window._processingPlayerStatus) {
        // Lock buttons BEFORE awaiting — player must not act until status resolves
        _lockPlayerActions();
        window._processingPlayerStatus = true;
        const canAct = await processPlayerTurnStart();
        window._processingPlayerStatus = false;
        if (!canAct) {
            addBattleLog('⏭️ Seu Pokémon não conseguiu agir por causa do status!');
            socket.emit('battle_action', {
                action_by: 'player', action_type: 'pass',
                move_name: 'Status impediu', damage: 0,
                player_status_damage: window._playerPreTurnStatusDamage || 0,
                message: 'Não pôde agir'
            });
        } else {
            // Status resolved but player can act — re-enable buttons
            document.querySelectorAll('#battle-player-moves .selectable-move').forEach(btn => {
                btn.style.opacity = '1';
                btn.style.pointerEvents = 'auto';
            });
            document.getElementById('btn-pass-turn')?.classList.remove('hidden');
        }
    }
};

// Status handling for master-applied effects is done inside the main battle_update handler above
// (bs.player_status sync at lines ~588-595). No second handler needed.


// ============================================
// WILD POKEMON AUTO-ATTACK (AI)
// ============================================
async function wildPokemonAutoAttack(force) {
    if (!battleActive || !window.currentBattleData || window.wildFainted) return;
    if (window.currentTurn !== 'wild') return;
    // Modo manual (auto OFF): o MESTRE conduz o selvagem — o cliente não age.
    // Exceção: force=true vem do botão ⚡ Destravar do próprio mestre.
    if (window._wildAuto === false && !force) return;
    // Prevent re-entry: if the wild is already acting, exit
    if (window._wildIsActing) return;
    window._wildIsActing = true;
    
    try {
        await _executeWildTurn();
    } finally {
        // Release the flag after a delay to prevent the battle_update response from re-triggering
        setTimeout(() => { window._wildIsActing = false; }, 600);
    }
}

// Tipos PT → EN (usado pela IA do selvagem)
const _WILD_TYPE_PT_EN = {
    'fogo':'fire', 'água':'water', 'grama':'grass', 'elétrico':'electric',
    'gelo':'ice', 'lutador':'fighting', 'venenoso':'poison', 'terra':'ground',
    'voador':'flying', 'psíquico':'psychic', 'inseto':'bug', 'pedra':'rock',
    'fantasma':'ghost', 'dragão':'dragon', 'sombrio':'dark', 'aço':'steel',
    'fada':'fairy', 'normal':'normal'
};

// Moves que a IA reconhece como cura
const _WILD_HEAL_MOVES = new Set(['rest','recover','roost','synthesis','moonlight',
    'morning sun','soft-boiled','milk drink','slack off','wish','heal order']);

function wildChooseBestMove(wildMoves, enemy, playerPoke) {
    // Pontua cada move e sorteia com pesos (mesma lógica da IA de NPC no servidor):
    // super efetivo e STAB valem mais, imune quase nunca, status quando o alvo
    // está "limpo", cura quando o HP do selvagem está abaixo de 35%.
    const pVulns = (playerPoke?.vulnerabilities || []).map(t => t.toLowerCase());
    const pResists = (playerPoke?.resistances || []).map(t => t.toLowerCase());
    const pImmune = (playerPoke?.immunities || []).map(t => t.toLowerCase());
    const wildTypes = (enemy?.types || []).map(t => t.toLowerCase());
    const maxHp = enemy?.maxHp || enemy?.hp || 20;
    const curHp = (enemy?.currentHp !== undefined) ? enemy.currentHp : maxHp;
    const hpRatio = Math.max(0, curHp) / maxHp;
    const targetHasStatus = !!window.playerPokemonStatus;

    const scored = wildMoves.map(name => {
        const md = MOVES_CACHE[name] || {};
        const typeRaw = (md.type || '').toLowerCase();
        const typeEn = _WILD_TYPE_PT_EN[typeRaw] || typeRaw;
        const isStatus = md.category === 'status' || !md.baseDamage;
        let score;
        if (isStatus) {
            const lower = name.toLowerCase();
            if (_WILD_HEAL_MOVES.has(lower)) score = hpRatio < 0.35 ? 60 : 1;
            else if (targetHasStatus) score = 2;
            else score = 18;
        } else {
            score = 20;
            if (pImmune.includes(typeEn)) score = 1;
            else if (pVulns.includes(typeEn)) score = 45;
            else if (pResists.includes(typeEn)) score = 8;
            if (wildTypes.includes(typeEn) || wildTypes.includes(typeRaw)) score += 6; // STAB
        }
        return { name, score: Math.max(1, score) };
    });

    const total = scored.reduce((s, m) => s + m.score, 0);
    let r = Math.random() * total;
    for (const m of scored) {
        r -= m.score;
        if (r <= 0) return m.name;
    }
    return scored[scored.length - 1].name;
}

async function _executeWildTurn() {
    const enemy = window.currentBattleData.enemy;
    const playerPoke = window.currentBattleData.playerPokemon;
    const wildLevel = currentEncounter?.level || enemy?.level || 5;
    const wildStats = enemy?.stats || {};
    
    // === PRE-TURN: Process wild pokemon's status (poison/burn damage, paralysis/sleep/freeze check) ===
    let wildPreTurnStatusDamage = 0;
    window._wildPreTurnStatusDamage = 0;
    if (window.wildPokemonStatus) {
        try {
            const resp = await fetch('/api/check-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'turn_start',
                    pokemon_status: window.wildPokemonStatus,
                    max_hp: enemy?.maxHp || enemy?.hp || 20
                })
            });
            const statusResult = await resp.json();
            statusResult.messages.forEach(msg => addBattleLog(`🔴 ${msg}`));
            
            if (statusResult.damage > 0) {
                wildPreTurnStatusDamage = statusResult.damage;
                window._wildPreTurnStatusDamage = statusResult.damage;
                // Apply status damage to wild HP (use state variable, not DOM)
                const maxHp = enemy?.maxHp || enemy?.hp || 20;
                const currentHp = (enemy.currentHp !== undefined) ? enemy.currentHp : maxHp;
                const newHp = Math.max(-30, currentHp - statusResult.damage);
                enemy.currentHp = newHp;
                document.getElementById('battle-enemy-hp-text-full').textContent = `${newHp}/${maxHp} HP`;
                setHpBar('battle-enemy-hp-bar-full', newHp, maxHp);
                const condName = window.statusEffectsData?.conditions?.[window.wildPokemonStatus.condition]?.name || window.wildPokemonStatus.condition;
                // Check if wild fainted from status damage
                if (newHp <= 0) {
                    addBattleLog(`💀 Pokémon Selvagem desmaiou por ${condName}!`);
                    window.wildFainted = true;
                    window.currentTurn = 'player';
                    updateTurnUI();
                    // Sync status damage with server
                    socket.emit('battle_action', {
                        action_by: 'master', action_type: 'pass',
                        move_name: 'Desmaiou por status', damage: 0,
                        wild_status_damage: wildPreTurnStatusDamage,
                        message: 'Desmaiou por dano de condição'
                    });
                    return;
                }
            }
            if (statusResult.turns_active && window.wildPokemonStatus) window.wildPokemonStatus.turns_active = statusResult.turns_active;
            if (statusResult.status_removed) {
                window.wildPokemonStatus = null;
                updateStatusDisplay();
                socket.emit('status_resolved', { target: 'wild' });
            }
            if (!statusResult.can_act) {
                addBattleLog(`🔴 Pokémon Selvagem não conseguiu agir!`);
                // Pass the turn to player without attacking, but sync status damage
                socket.emit('battle_action', {
                    action_by: 'master', action_type: 'pass',
                    move_name: 'Status impediu', damage: 0,
                    wild_status_damage: wildPreTurnStatusDamage,
                    message: 'Selvagem não pôde agir'
                });
                return;
            }
        } catch(e) { console.error('Wild status check failed:', e); }
    }
    
    // === MAIN TURN: Pick a move and attack ===
    let wildMoves = currentEncounter?.wild_moves || enemy?.startingMoves || ['Tackle'];
    // Filter out junk entries (single common words that are parts of move names, copyright text)
    const junkWords = ['down', 'up', 'out', 'off', 'in', 'on', 'by', 'to', 'the', 'a', 'an', 'or', 'and', 'is', 'not', 'this', 'of', 'for'];
    wildMoves = wildMoves.filter(m => m && m.length > 2 && !junkWords.includes(m.toLowerCase()) && !m.includes('©') && !m.toLowerCase().includes('unofficial') && !m.toLowerCase().includes('wizards') && !m.toLowerCase().includes('nintendo') && !m.toLowerCase().includes('portions'));
    if (wildMoves.length === 0) wildMoves = ['Tackle'];

    // Load any missing move data before choosing (AI precisa de tipo/categoria)
    const missing = wildMoves.filter(m => !MOVES_CACHE[m]);
    if (missing.length > 0) {
        try {
            const resp = await fetch('/api/moves/batch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ moves: missing })
            });
            const data = await resp.json();
            Object.assign(MOVES_CACHE, data);
        } catch(e) {}
    }

    // IA: escolhe move ponderando efetividade, STAB, status e cura
    let moveName = wildChooseBestMove(wildMoves, enemy, playerPoke);
    let moveData = MOVES_CACHE[moveName] || {};

    // Moves imprevisíveis (Metronome/Copycat/Mirror Move...): viram um move de
    // DANO aleatório do cache e seguem pelo caminho de ataque normal
    const VARIABLE_DMG_MOVES = new Set(['metronome', 'mirror move', 'copycat', 'assist', 'me first', 'mimic', 'sketch']);
    if (VARIABLE_DMG_MOVES.has(moveName.toLowerCase())) {
        const pool = Object.keys(MOVES_CACHE).filter(n =>
            MOVES_CACHE[n]?.baseDamage && ['physical', 'special'].includes(MOVES_CACHE[n]?.category));
        const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : 'Tackle';
        addBattleLog(`🔴 🎲 <strong>${moveName}</strong> → <strong>${pick}</strong>!`);
        moveName = pick;
        moveData = MOVES_CACHE[pick] || {};
    }
    
    // If move not found in cache, skip it (bad data)
    if (!moveData.name && !moveData.baseDamage && !moveData.type) {
        addBattleLog(`🔴 Selvagem usou <strong>${moveName}</strong> → Move ${moveName} não encontrado`);
        socket.emit('battle_action', {
            action_by: 'master', action_type: 'attack',
            move_name: moveName, damage: 0,
            wild_status_damage: wildPreTurnStatusDamage,
            message: `Move ${moveName} não encontrado`
        });
        return;
    }
    
    // NEW STAT SYSTEM: Physical (ATK) or Special (SPA)
    const moveCategory = moveData.category || 'physical';
    let moveMod = 0;
    if (moveCategory === 'physical') {
        // Apply Intimidate penalty to ATK modifier
        const intimidatePenalty = window._wildIntimidateMod || 0;
        const rawATK = (wildStats.ATK || wildStats.STR || 10) + intimidatePenalty * 2;
        moveMod = Math.floor((rawATK - 10) / 2);
    } else {
        moveMod = Math.floor(((wildStats.SPA || wildStats.INT || 10) - 10) / 2);
    }

    // Proficiency for wild (1-100 scale)
    const profBonus = getProficiencyForLevel(wildLevel);
    
    // Status/utility move - check by name first (some status moves have baseDamage in JSON for reduction purposes)
    const ALWAYS_STATUS_MOVES = ['harden', 'withdraw', 'iron defense', 'acid armor', 'barrier', 'cotton guard',
        'cosmic power', 'defend order', 'swords dance', 'bulk up', 'calm mind', 'dragon dance', 
        'nasty plot', 'quiver dance', 'shell smash', 'work up', 'curse', 'stockpile',
        'amnesia', 'double team', 'minimize', 'growth', 'meditate', 'sharpen',
        'belly drum', 'coil', 'shift gear', 'autotomize', 'rock polish', 'agility',
        'light screen', 'reflect', 'safeguard', 'mist', 'aurora veil',
        'rest', 'recover', 'roost', 'synthesis', 'moonlight', 'soft-boiled', 'milk drink',
        'protect', 'detect', 'endure', 'spiky shield', 'baneful bunker',
        'toxic', 'will-o-wisp', 'thunder wave', 'hypnosis', 'sleep powder', 'stun spore',
        'confuse ray', 'swagger', 'supersonic', 'sweet kiss', 'sing', 'grass whistle',
        'scary face', 'string shot', 'cotton spore', 'growl', 'leer', 'tail whip', 'screech',
        'smokescreen', 'sand attack', 'flash', 'charm', 'fake tears', 'metal sound',
        'rain dance', 'sunny day', 'sandstorm', 'hail', 'attract', 'taunt', 'encore',
        'disable', 'torment', 'spite', 'wish', 'heal bell', 'aromatherapy',
        'venom drench', 'toxic spikes', 'spikes', 'stealth rock', 'sticky web'];
    
    if (!moveData.baseDamage || ALWAYS_STATUS_MOVES.includes(moveName.toLowerCase())) {
        await processWildStatusMove(moveName);
        return;
    }
    
    // ══ SISTEMA v2: d20 vs Accuracy do move; dano = dados(Power) × razão ══
    const playerStats = playerPoke?.stats || {};
    const accuracy = moveData.accuracy ?? null;
    const powerNum = moveData.power_num ?? null;

    // stages de acerto/evasão deslizam o d20 (flat, escala do dado)
    const wStages = window._wildStages || {};
    const pStages = window._playerStages || {};
    const atkStage = (wStages.attack_roll || 0) + (window.wildAccuracyMod || 0);
    const evasion = (pStages.AC || 0);

    const attackRoll = Math.floor(Math.random() * 20) + 1;
    const isCrit = attackRoll === 20;
    const hits = BattleMath.rollHits(attackRoll, accuracy, atkStage, evasion);
    const thr = BattleMath.missThreshold(accuracy);
    const accLabel = accuracy ? `Acc ${accuracy}%` : 'não erra';
    const categoryLabel = moveCategory === 'physical' ? '⚔️' : '✨';

    if (!hits) {
        addBattleLog(`🔴 Selvagem usou <strong>${moveName}</strong> ${categoryLabel} → d20(${attackRoll}) ≤ ${thr} (${accLabel}) ❌ Errou!`);
        socket.emit('battle_action', {
            action_by: 'master', action_type: 'attack',
            move_name: moveName, damage: 0,
            wild_status_damage: wildPreTurnStatusDamage,
            message: `Errou (d20 ${attackRoll} ≤ ${thr})`
        });
        return;
    }

    // stats efetivos (stages multiplicativos ×(2+n)/2, paralisia SPE ×0.5)
    function effStat(stats, stages, key, status) {
        let v = (stats?.[key] || 10) * BattleMath.stageMult(stages?.[key] || 0);
        if (status?.condition === 'paralisado' && key === 'SPE') v *= 0.5;
        return Math.max(1, Math.floor(v));
    }
    const atkKey = moveCategory === 'special' ? 'SPA' : 'ATK';
    const atkEff = effStat(wildStats, wStages, atkKey, window.wildPokemonStatus);
    // postura defensiva do JOGADOR define o denominador + taxa
    const pMode = window.playerDefenseMode || 1;
    const defKey = BattleMath.defenseStatKey(moveCategory, pMode);
    const defEff = effStat(playerStats, pStages, defKey, window.playerPokemonStatus);
    const tax = BattleMath.defenseTax(pMode);
    const modeLabel = pMode !== 1 ? ` [${BattleMath.DEFENSE_MODES[pMode].label} ×${tax}]` : '';

    // dados do Power (escala por nível) — crítico rola 2×
    const dice = BattleMath.diceForPower(powerNum || 40, wildLevel);
    let diceTotal = rollDamageFromString(dice, wildLevel);
    if (isCrit) diceTotal += rollDamageFromString(dice, wildLevel);

    // STAB ×1.5 (Blaze/Overgrow/Torrent/Swarm com HP ≤ 25% → ×2)
    const wildTypes = (enemy?.types || []).map(t => t.toLowerCase());
    const moveType = (moveData.type || '').toLowerCase();
    const isStab = wildTypes.includes(moveType);
    let stabMult = null;
    if (isStab) {
        const abilityName = ((typeof enemy?.ability === 'object' ? enemy.ability?.name : enemy?.ability) || '').toLowerCase();
        const boostMap = { blaze: 'fogo', overgrow: 'grama', torrent: 'água', swarm: 'inseto' };
        const wMaxHp = enemy?.maxHp || enemy?.hp || 20;
        const wCurHp = (enemy?.currentHp !== undefined) ? enemy.currentHp : wMaxHp;
        if (boostMap[abilityName] === moveType && wCurHp <= wMaxHp * 0.25) {
            stabMult = 2.0;
            addBattleLog(`🔥 <strong>${abilityName}</strong>: STAB dobrado (HP baixo)!`);
        }
    }

    // queimado corta dano físico do selvagem pela metade
    const wildBurned = moveCategory === 'physical' && window.wildPokemonStatus?.condition === 'queimado';

    // efetividade de tipo
    const typeMapPtToEn2 = {
        'fogo':'fire', 'água':'water', 'grama':'grass', 'elétrico':'electric',
        'gelo':'ice', 'lutador':'fighting', 'venenoso':'poison', 'terra':'ground',
        'voador':'flying', 'psíquico':'psychic', 'inseto':'bug', 'pedra':'rock',
        'fantasma':'ghost', 'dragão':'dragon', 'sombrio':'dark', 'aço':'steel',
        'fada':'fairy', 'normal':'normal'
    };
    const wildMoveTypeEn = typeMapPtToEn2[moveType] || moveType;
    const pVulns = (playerPoke?.vulnerabilities || []).map(t => t.toLowerCase());
    const pResists = (playerPoke?.resistances || []).map(t => t.toLowerCase());
    const pImmunities = (playerPoke?.immunities || []).map(t => t.toLowerCase());
    let effectiveness = 1;
    let effectLabel = '';
    if (pImmunities.includes(wildMoveTypeEn)) {
        effectiveness = 0; effectLabel = '⛔ Imune';
    } else {
        if (pVulns.includes(wildMoveTypeEn)) effectiveness *= 2;
        if (pResists.includes(wildMoveTypeEn)) effectiveness *= 0.5;
    }
    if (effectiveness > 1) effectLabel = `⚡ Super Efetivo (x${effectiveness})`;
    else if (effectiveness < 1 && effectiveness > 0) effectLabel = `🛡️ Não Efetivo (x${effectiveness})`;

    let damage = BattleMath.damage(diceTotal, atkEff, defEff, isStab, effectiveness, tax, wildBurned, stabMult, wildLevel);
    const ratio = Math.max(0.5, Math.min(2, atkEff / Math.max(1, defEff)));

    // Check player pokemon ability against wild move
    const playerAbility = (playerPoke?.ability || '').toLowerCase();
    if (damage > 0 && playerAbility) {
        const pAbCheck = checkAbilityVsMove(playerAbility, wildMoveTypeEn, damage,
            playerPoke.currentHp, playerPoke.maxHp);
        if (pAbCheck.blocked) {
            damage = 0;
            addBattleLog(`🛡️ <strong>${playerAbility}</strong>: ${pAbCheck.message}`);
            if (pAbCheck.heal) {
                const slot = playerTeam.findIndex(p => p.name === playerPoke.name || p.nickname === playerPoke.nickname);
                if (slot >= 0) {
                    playerTeam[slot].currentHp = Math.min(playerTeam[slot].maxHp, (playerTeam[slot].currentHp || 0) + pAbCheck.heal);
                    refreshTeamDisplay();
                }
            }
        } else if (pAbCheck.modified_damage !== damage) {
            addBattleLog(`🛡️ <strong>${playerAbility}</strong>: ${pAbCheck.message}`);
            damage = pAbCheck.modified_damage;
        }
    }

    // NÃO logamos o dano aqui: o servidor recalcula o ataque do selvagem
    // (autoritativo) e devolve o log detalhado — quem loga é o handler de
    // battle_update. Evita mostrar dois números diferentes para o mesmo golpe.

    // Status on-hit do selvagem é rolado no SERVIDOR (dados canônicos)
    socket.emit('battle_action', {
        action_by: 'master', action_type: 'attack',
        move_name: moveName, move_type: wildMoveTypeEn, damage: damage,
        attack_roll: attackRoll,
        wild_status_damage: wildPreTurnStatusDamage,
        message: `d20(${attackRoll}) vs ${accLabel}${isCrit ? ' Crítico!' : ''}`
    });
}

// checkWildStatusOnHit foi removida: o status on-hit do selvagem agora é rolado
// no servidor (fonte canônica, independe de statusEffectsData no cliente). O badge
// aparece pela sincronização de bs.player_status no handler de battle_update.


// ============================================
// POKEMON XP & LEVEL UP SYSTEM
// ============================================
// XP/level-up/evolução da vitória contra selvagem são calculados 100% no
// SERVIDOR (apply_battle_rewards) e chegam prontos pelo battle_rewards.
socket.on('battle_rewards', (data) => {
    const poke = data.pokemon || {};
    const name = poke.nickname || poke.name || 'Pokémon';
    addBattleLog(`⭐ ${name} ganhou <strong>${data.xp_gained} XP</strong>!${data.leveled_up ? ' 🎉 SUBIU DE NÍVEL!' : ''}`);
    if (data.leveled_up) {
        addBattleLog(`📈 ${name} agora é <strong>Nv.${data.new_level}</strong>!`);
        playSound('levelup');
        const oldPoke = playerTeam[data.slot];
        if (oldPoke) checkMoveDiceUpgrades(poke, oldPoke.level || 1, data.new_level);
    }
    if (typeof data.slot === 'number' && data.slot >= 0 && data.slot < playerTeam.length) {
        playerTeam[data.slot] = poke;
        refreshTeamDisplay();
    }
});

function checkPokemonLevelUp(poke) {
    // XP table matching server (per-level XP needed)
    const XP_TABLE = [5,7,9,11,14,17,21,25,29,35,42,50,60,72,86,102,121,142,166,192,221,254,289,327,369,413,461,511,565,623,683,747,815,886,961,1040,1123,1210,1301,1397,1498,1603,1718,1841,1973,2115,2267,2430,2604,2791,2991,3206,3436,3683,3948,4232,4536,4862,5212,5587,5989,6420,6882,7377,7908,8477,9087,9741,10442,11193,11998,12861,13786,14778,15842,16982,18204,19514,20919,22425,24039,25769,27624,29612,31744,34029,36479,39105,41920,44938,48173,51641,55359,59344,63616,68196,73106,78369,84011,90059];
    
    const currentLevel = poke.level || 1;
    if (currentLevel >= 100) return false;
    
    const totalXp = poke.totalXp || 0;
    // Calculate total XP needed to reach next level
    let xpNeededForCurrent = 0;
    for (let i = 0; i < currentLevel - 1 && i < XP_TABLE.length; i++) {
        xpNeededForCurrent += XP_TABLE[i];
    }
    const xpForNext = xpNeededForCurrent + XP_TABLE[currentLevel - 1];
    
    if (totalXp >= xpForNext) {
        const oldLevel = currentLevel;
        poke.level = currentLevel + 1;
        // Custom EVs: saldo derivado do orçamento (Potencial + Treinamento) menos
        // o custo progressivo já gasto
        const [ec, et] = BattleMath.parseEvolutionStage(poke.evolutionStage);
        const budget = BattleMath.pointsBudget(poke.level, ec, et,
            poke.potential_evo_bonus || 0, poke.potential_special || 0, poke.training_bonus || 0);
        poke.statPointsAvailable = Math.max(0, budget - BattleMath.trainingSpent(poke.training || {}));
        // Stats/HP recalculados pela fórmula v2 no refresh via /api/pokemon/stats
        // (updatePokemonInSheet); aqui só o full heal de level-up
        poke.currentHp = poke.maxHp; // Full heal on level up

        playSound('levelup');
        // Notify dice upgrades for each move
        checkMoveDiceUpgrades(poke, oldLevel, poke.level);

        // Check for further level ups
        checkPokemonLevelUp(poke);
        return true;
    }
    
    // Update xp to next for display
    poke.xpToNext = xpForNext - totalXp;
    return false;
}

// When trainer receives XP from master (quests), distribute to Pokemon team
socket.on('xp_update', async (data) => {
    // Distribute XP to pokemon team
    if (data.xp && playerTeam.length > 0) {
        // XP per pokemon = total XP gained / number of pokemon in team
        const xpPerPoke = Math.floor((data.xp - (TRAINER_DATA.xp || 0)) / playerTeam.length);
        if (xpPerPoke > 0) {
            let anyLevelUp = false;
            playerTeam.forEach(poke => {
                poke.xp = (poke.xp || 0) + xpPerPoke;
                poke.totalXp = (poke.totalXp || 0) + xpPerPoke;
                if (checkPokemonLevelUp(poke)) anyLevelUp = true;
            });
            if (anyLevelUp) {
                alert('🎉 Um ou mais Pokémon subiram de nível! Verifique o time.');
            }
            await saveTeam();
        }
        // Update trainer data
        TRAINER_DATA.xp = data.xp;
        TRAINER_DATA.level = data.level;
        TRAINER_DATA.xp_to_next = data.xp_to_next;
    }
});


// ============================================
// BATTLE ITEMS (Use items during battle)
// ============================================
const BATTLE_ITEMS = {
    'Potion': { type: 'heal', heal: 20, description: 'Cura 20 HP' },
    'Super Potion': { type: 'heal', heal: 50, description: 'Cura 50 HP' },
    'Hyper Potion': { type: 'heal', heal: 200, description: 'Cura 200 HP' },
    'Max Potion': { type: 'heal', heal: 9999, description: 'Cura todo HP' },
    'Full Restore': { type: 'full_restore', heal: 9999, description: 'Cura todo HP e remove status' },
    'Full Heal': { type: 'cure_status', description: 'Remove qualquer status' },
    'Antidote': { type: 'cure_specific', cures: ['badly_poisoned', 'badly_poisoned'], description: 'Cura veneno' },
    'Burn Heal': { type: 'cure_specific', cures: ['queimado'], description: 'Cura queimadura' },
    'Ice Heal': { type: 'cure_specific', cures: ['congelado'], description: 'Cura congelamento' },
    'Awakening': { type: 'cure_specific', cures: ['dormindo'], description: 'Acorda o Pokémon' },
    'Paralyze Heal': { type: 'cure_specific', cures: ['paralisado'], description: 'Cura paralisia' },
    'Revive': { type: 'revive', heal_pct: 0.5, description: 'Revive com 50% HP' },
    'Max Revive': { type: 'revive', heal_pct: 1.0, description: 'Revive com 100% HP' },
    'Rare Candy': { type: 'level_up', description: 'Sobe 1 nível' },
    // Itens X: o SERVIDOR aplica +1 estágio real (mapeado pelo nome do item)
    'X Attack': { type: 'buff', description: '+1 estágio de Ataque nesta batalha' },
    'X Defense': { type: 'buff', description: '+1 estágio de Defesa nesta batalha' },
    'X Speed': { type: 'buff', description: '+1 estágio de Velocidade nesta batalha' },
    'X Sp. Atk': { type: 'buff', description: '+1 estágio de Atq. Especial nesta batalha' },
    'X Sp. Def': { type: 'buff', description: '+1 estágio de Def. Especial nesta batalha' },
};

function openBattleItems() {
    if (window.currentTurn !== 'player' && !window.wildFainted) {
        alert('Não é seu turno!'); return;
    }
    
    const bag = window.bagItems || [];
    const usableItems = bag.filter(item => {
        const normalized = item.name.toLowerCase().replace(/\s+/g, ' ');
        return Object.keys(BATTLE_ITEMS).some(k => k.toLowerCase() === normalized);
    });
    
    if (usableItems.length === 0) {
        alert('Nenhum item utilizável em batalha na sua bolsa!');
        return;
    }
    
    let html = '<h3>🎒 Usar Item</h3><p style="color:var(--text-muted);font-size:0.8rem;">Usar um item gasta seu turno.</p>';
    html += '<div style="display:flex;flex-direction:column;gap:0.5rem;margin-top:1rem;">';
    
    usableItems.forEach(item => {
        const itemData = Object.entries(BATTLE_ITEMS).find(([k]) => k.toLowerCase() === item.name.toLowerCase().replace(/\s+/g, ' '));
        const info = itemData ? itemData[1] : {};
        html += `
            <div class="switch-option" onclick="useBattleItem('${item.name.replace(/'/g, "\\'")}')">
                ${item.file ? `<img src="/static/img/items/${item.file}" width="24" height="24" style="image-rendering:pixelated;vertical-align:middle;margin-right:0.5rem;">` : ''}
                <strong>${item.name}</strong> (x${item.qty}) — ${info.description || ''}
            </div>
        `;
    });
    html += '</div>';
    
    // Show in battle log area temporarily
    const log = document.getElementById('battle-log-full');
    const originalLog = log.innerHTML;
    log.innerHTML = html + `<button class="btn btn-secondary" style="margin-top:1rem;" onclick="document.getElementById('battle-log-full').innerHTML='${originalLog.replace(/'/g, "\\'")}'; ">Cancelar</button>`;
}

function useBattleItem(itemName) {
    const itemData = Object.entries(BATTLE_ITEMS).find(([k]) => k.toLowerCase() === itemName.toLowerCase().replace(/\s+/g, ' '));
    if (!itemData) return;
    const [, info] = itemData;
    const poke = window.currentBattleData?.playerPokemon;
    if (!poke) return;
    
    // Apply item effect
    if (info.type === 'heal') {
        const oldHp = poke.currentHp || 0;
        const maxHp = poke.maxHp || 20;
        poke.currentHp = Math.min(maxHp, oldHp + info.heal);
        const healed = poke.currentHp - oldHp;
        addBattleLog(`🧪 Usou <strong>${itemName}</strong>! ${poke.nickname || poke.name} recuperou ${healed} HP. (${poke.currentHp}/${maxHp})`);
        document.getElementById('battle-player-hp-text-full').textContent = `${poke.currentHp}/${maxHp} HP`;
        setHpBar('battle-player-hp-bar-full', poke.currentHp, maxHp);
    } else if (info.type === 'full_restore') {
        poke.currentHp = poke.maxHp || 20;
        window.playerPokemonStatus = null;
        updateStatusDisplay();
        addBattleLog(`🧪 Usou <strong>${itemName}</strong>! HP cheio + status curado!`);
        document.getElementById('battle-player-hp-text-full').textContent = `${poke.currentHp}/${poke.maxHp} HP`;
        setHpBar('battle-player-hp-bar-full', poke.currentHp, poke.maxHp);
    } else if (info.type === 'cure_status' || info.type === 'cure_specific') {
        if (window.playerPokemonStatus) {
            if (info.type === 'cure_status' || (info.cures && info.cures.includes(window.playerPokemonStatus.condition))) {
                addBattleLog(`🧪 Usou <strong>${itemName}</strong>! Status curado!`);
                window.playerPokemonStatus = null;
                updateStatusDisplay();
            } else {
                addBattleLog(`❌ ${itemName} não cura esta condição.`);
                return; // Don't consume
            }
        } else {
            addBattleLog(`❌ Seu Pokémon não tem nenhuma condição.`);
            return;
        }
    } else if (info.type === 'buff') {
        // Itens X aplicam um ESTÁGIO real no servidor (consome o turno, como
        // nos jogos). Antes o cliente somava numa chave-lixo (STR/DEX/INT) sem
        // efeito no dano, que é server-autoritativo.
        addBattleLog(`🧪 Usou <strong>${itemName}</strong>!`);
        socket.emit('battle_action', {
            action_by: 'player', action_type: 'use_item', item_name: itemName,
            player_status_damage: window._playerPreTurnStatusDamage || 0
        });
        return;   // servidor consome o item da bolsa e devolve o battle_update
    }

    // Consume item from bag (itens de cura/status — não server-side)
    const bagIdx = window.bagItems.findIndex(i => i.name.toLowerCase() === itemName.toLowerCase());
    if (bagIdx >= 0) {
        window.bagItems[bagIdx].qty -= 1;
        if (window.bagItems[bagIdx].qty <= 0) window.bagItems.splice(bagIdx, 1);
    }
    
    // Using item costs the turn (emit pass)
    socket.emit('battle_action', {
        action_by: 'player', action_type: 'item',
        move_name: `Usou ${itemName}`, damage: 0,
        player_status_damage: window._playerPreTurnStatusDamage || 0,
        message: info.description
    });
    
    // Restore battle log view
    const log = document.getElementById('battle-log-full');
    if (log && !log.querySelector('.battle-end-actions')) {
        // Log is back to normal after battle_update processes
    }
}


// ============================================
// PROCESS STATUS MOVES (calls server for auto-detection)
// ============================================
async function processStatusMove(moveName, attackerPoke, targetPoke) {
    // Cancel turn timer - action was taken
    clearTurnCountdown();
    _lockPlayerActions();
    
    // Build attacker stats for the server (includes ATK/DEF/SPA/SPD/SPE
    // from the new stat system — the server maps saves/DC from them)
    const attackerStats = {
        ...(attackerPoke?.stats || {}),
        level: attackerPoke?.level || 1,
        proficiency: attackerPoke?.proficiency || getProficiencyForLevel(attackerPoke?.level || 1),
        maxHp: attackerPoke?.maxHp || 20,
        currentHp: attackerPoke?.currentHp ?? attackerPoke?.maxHp ?? 20
    };
    const targetStats = {
        ...(targetPoke?.stats || {}),
        level: targetPoke?.level || currentEncounter?.level || 5,
        currentHp: targetPoke?.currentHp ?? targetPoke?.hp ?? 20
    };
    
    try {
        const resp = await fetch('/api/process-status-move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ move_name: moveName, attacker_stats: attackerStats, target_stats: targetStats, side: 'player' })
        });
        const result = await resp.json();

        // v3: cura instantânea em recarga — NÃO consome o turno; escolha outro
        if (result.blocked) {
            addBattleLog(`⏳ <strong>${moveName}</strong> — ${result.message}`);
            _unlockPlayerActions();
            return;
        }

        addBattleLog(`▶️ <strong>${moveName}</strong> → ${result.message}`);
        // recarga de cura instantânea: espelha nos botões (como os ataques)
        if (result.cooldown) _trackPlayerMoveUse(moveName, result.cooldown);

        // Teleport: foge da batalha selvagem (ignora até prisão — teletransporte)
        if (result.effect_type === 'flee') {
            playSound('run');
            fleeBattle();
            return;
        }

        // Dano fixo (Night Shade/Pain Split/OHKO/Final Gambit): ignora CA; o
        // servidor aplica dano no selvagem, heal em você (Pain Split) e
        // self_damage em você (Final Gambit/Perish Song).
        if (result.effect_type === 'fixed_damage' && (result.damage > 0 || result.self_damage > 0)) {
            socket.emit('battle_action', {
                action_by: 'player', action_type: 'status',
                move_name: moveName, damage: result.damage || 0,
                heal: result.heal || 0,
                player_status_damage: (window._playerPreTurnStatusDamage || 0) + (result.self_damage || 0),
                message: result.message
            });
            return;
        }

        // Haze: anula buffs/debuffs dos dois lados (servidor zera as stages)
        if (result.effect_type === 'reset_stages') {
            socket.emit('battle_action', {
                action_by: 'player', action_type: 'status',
                move_name: moveName, damage: 0, reset_stages: true,
                player_status_damage: window._playerPreTurnStatusDamage || 0,
                message: result.message
            });
            return;
        }

        // Psych Up/Heart Swap/Topsy-Turvy: operação sobre stages no servidor
        if (result.effect_type === 'stage_op') {
            socket.emit('battle_action', {
                action_by: 'player', action_type: 'status',
                move_name: moveName, damage: 0, stage_op: result.op,
                player_status_damage: window._playerPreTurnStatusDamage || 0,
                message: result.message
            });
            return;
        }

        // Apply effects based on result
        if (result.status_applied) {
            window.wildPokemonStatus = { condition: result.status_applied, turns_active: 0 };
            const cond = window.statusEffectsData?.conditions?.[result.status_applied];
            if (cond) addBattleLog(`${cond.icon} Pokémon selvagem ficou <strong>${cond.name}</strong>!`);
            updateStatusDisplay();
        }
        
        if (result.stat_changes) {
            // Log apenas. A aplicação REAL é server-autoritativa (estágios em
            // wild_stat_stages, que voltam no battle_update) — o cliente NÃO
            // soma em targetPoke.stats (era double-count com os estágios).
            for (const [stat, value] of Object.entries(result.stat_changes)) {
                const nm = { attack_roll: 'Precisão', ATK: 'Ataque', DEF: 'Defesa',
                             SPA: 'Atq.Esp.', SPD: 'Def.Esp.', SPE: 'Velocidade' }[stat] || stat;
                addBattleLog(`📊 ${nm} do selvagem: ${value > 0 ? '+' : ''}${value} estágio`);
            }
        }
        
        if (result.effect_type === 'heal' && result.heal) {
            // Heal the attacker (player's pokemon)
            const poke = window.currentBattleData?.playerPokemon;
            if (poke) {
                const oldHp = poke.currentHp || 0;
                poke.currentHp = Math.min(poke.maxHp || 20, oldHp + result.heal);
                addBattleLog(`💚 Recuperou ${poke.currentHp - oldHp} HP! (${poke.currentHp}/${poke.maxHp})`);
                document.getElementById('battle-player-hp-text-full').textContent = `${poke.currentHp}/${poke.maxHp} HP`;
                setHpBar('battle-player-hp-bar-full', poke.currentHp, poke.maxHp);
            }
        }
        
        if (result.effect_type === 'buff' && result.stat_changes) {
            // Log apenas — a aplicação REAL é server-autoritativa (player_stat_stages
            // no battle_update). O cliente não soma em poke.stats (era double-count).
            for (const [stat, value] of Object.entries(result.stat_changes)) {
                const nm = { ATK: 'Ataque', DEF: 'Defesa', SPA: 'Atq.Esp.',
                             SPD: 'Def.Esp.', SPE: 'Velocidade' }[stat] || stat;
                addBattleLog(`📊 Seu ${nm}: ${value > 0 ? '+' : ''}${value} estágio`);
            }
        }
        
        // Trapping moves (player traps the wild)
        if (TRAPPING_MOVES_PLAYER.has(moveName.toLowerCase())) {
            window._enemyTrapped = true;
            window._enemyTrappedBy = moveName;
            addBattleLog(`🔒 ${moveName} prendeu o Pokémon selvagem! Não pode fugir.`);
        }

        // Emit to server (costs turn). Inclui heal para o servidor sincronizar
        // o HP (antes, Recover em batalha selvagem curava só no display e o
        // próximo battle_update revertia a cura).
        socket.emit('battle_action', {
            action_by: 'player', action_type: 'status',
            move_name: moveName, damage: 0,
            heal: (result.effect_type === 'heal' && result.heal) ? result.heal : 0,
            player_status_damage: window._playerPreTurnStatusDamage || 0,
            status_effect: result.status_applied || null,
            message: result.message
        });
        
    } catch(e) {
        addBattleLog(`▶️ <strong>${moveName}</strong> usado! (efeito de utilidade)`);
        socket.emit('battle_action', {
            action_by: 'player', action_type: 'status',
            move_name: moveName, damage: 0,
            player_status_damage: window._playerPreTurnStatusDamage || 0,
            message: 'Move de status'
        });
    }
}

// Same for wild pokemon using status moves
async function processWildStatusMove(moveName) {
    const enemy = window.currentBattleData?.enemy;
    const playerPoke = window.currentBattleData?.playerPokemon;
    const wildLevel = currentEncounter?.level || 5;
    
    const attackerStats = {
        ...(enemy?.stats || {}),
        level: wildLevel,
        proficiency: getProficiencyForLevel(wildLevel),
        maxHp: enemy?.maxHp || enemy?.hp || 20,
        currentHp: enemy?.currentHp ?? enemy?.hp ?? 20
    };
    const targetStats = {
        ...(playerPoke?.stats || {}),
        level: playerPoke?.level || 1,
        currentHp: playerPoke?.currentHp ?? playerPoke?.maxHp ?? 20
    };
    
    try {
        const resp = await fetch('/api/process-status-move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ move_name: moveName, attacker_stats: attackerStats, target_stats: targetStats, side: 'wild' })
        });
        const result = await resp.json();

        // v3: cura do selvagem em recarga — ele hesita e perde a ação
        if (result.blocked) {
            addBattleLog(`⏳ Selvagem tentou <strong>${moveName}</strong>, mas está em recarga — perdeu a ação!`);
            socket.emit('battle_action', {
                action_by: 'master', action_type: 'pass',
                move_name: 'Passar', damage: 0,
                wild_status_damage: window._wildPreTurnStatusDamage || 0,
                message: `${moveName} em recarga — o selvagem hesitou`
            });
            return;
        }

        addBattleLog(`🔴 Selvagem usou <strong>${moveName}</strong> → ${result.message}`);

        // Teleport: o SELVAGEM foge da batalha
        if (result.effect_type === 'flee') {
            addBattleLog('<strong>🌀 O Pokémon selvagem se teletransportou para longe!</strong>');
            playSound('run');
            hideElement('encounter-result');
            hideElement('battle-area');
            showElement('no-battle-msg');
            currentEncounter = null;
            battleActive = false;
            socket.emit('end_encounter', { result: 'fled' });
            return;
        }

        // Dano fixo do selvagem (Night Shade/Pain Split/OHKO...): servidor
        // aplica dano no jogador, heal/self_damage no próprio selvagem
        if (result.effect_type === 'fixed_damage' && (result.damage > 0 || result.self_damage > 0)) {
            socket.emit('battle_action', {
                action_by: 'master', action_type: 'status',
                move_name: moveName, damage: result.damage || 0,
                heal: result.heal || 0,
                wild_status_damage: (window._wildPreTurnStatusDamage || 0) + (result.self_damage || 0),
                message: result.message
            });
            return;
        }

        // Haze: anula buffs/debuffs dos dois lados
        if (result.effect_type === 'reset_stages') {
            socket.emit('battle_action', {
                action_by: 'master', action_type: 'status',
                move_name: moveName, damage: 0, reset_stages: true,
                wild_status_damage: window._wildPreTurnStatusDamage || 0,
                message: result.message
            });
            return;
        }

        // Psych Up/Heart Swap/Topsy-Turvy do selvagem
        if (result.effect_type === 'stage_op') {
            socket.emit('battle_action', {
                action_by: 'master', action_type: 'status',
                move_name: moveName, damage: 0, stage_op: result.op,
                wild_status_damage: window._wildPreTurnStatusDamage || 0,
                message: result.message
            });
            return;
        }

        if (result.status_applied) {
            window.playerPokemonStatus = { condition: result.status_applied, turns_active: 0 };
            const cond = window.statusEffectsData?.conditions?.[result.status_applied];
            if (cond) addBattleLog(`${cond.icon} Seu Pokémon ficou <strong>${cond.name}</strong>!`);
            updateStatusDisplay();
        }
        
        if (result.stat_changes) {
            const poke = window.currentBattleData?.playerPokemon;
            for (const [stat, value] of Object.entries(result.stat_changes)) {
                if (stat === 'attack_roll') {
                    window.playerAccuracyMod = (window.playerAccuracyMod || 0) + value;
                    addBattleLog(`🎯 Sua precisão: ${value} (total: ${window.playerAccuracyMod})`);
                } else if (stat === 'AC' && poke) {
                    poke.ac = (poke.ac || 13) + value;
                    addBattleLog(`🛡️ Sua AC: ${value} (agora ${poke.ac})`);
                } else if (poke?.stats && stat in poke.stats) {
                    poke.stats[stat] = (poke.stats[stat] || 10) + value;
                    addBattleLog(`📊 Seu ${stat}: ${value}`);
                }
            }
        }
        
        if (result.effect_type === 'heal' && result.heal) {
            // Wild heals itself
            addBattleLog(`💚 Selvagem recuperou ${result.heal} HP!`);
            socket.emit('battle_action', {
                action_by: 'master', action_type: 'heal',
                move_name: moveName, heal: result.heal, damage: 0,
                wild_status_damage: window._wildPreTurnStatusDamage || 0,
                message: result.message
            });
            return;
        }
        
        // Trapping moves (wild traps the player)
        if (TRAPPING_MOVES_ENEMY.has(moveName.toLowerCase())) {
            window._playerTrapped = true;
            window._playerTrappedBy = moveName;
            addBattleLog(`🔒 ${moveName} prendeu seu Pokémon! Não pode trocar.`);
        }

        if (result.heal) {
            // drain_stat_heal (Strength Sap): effect_type 'debuff' + heal —
            // sem este campo o servidor nunca aplicava a cura do selvagem
            addBattleLog(`💚 Selvagem recuperou ${result.heal} HP!`);
        }
        socket.emit('battle_action', {
            action_by: 'master', action_type: 'status',
            move_name: moveName, damage: 0,
            heal: result.heal || 0,
            wild_status_damage: window._wildPreTurnStatusDamage || 0,
            status_effect: result.status_applied || null,
            message: result.message
        });
    } catch(e) {
        addBattleLog(`🔴 Selvagem usou <strong>${moveName}</strong>! (status)`);
        socket.emit('battle_action', {
            action_by: 'master', action_type: 'status',
            move_name: moveName, damage: 0,
            wild_status_damage: window._wildPreTurnStatusDamage || 0,
            message: 'Status move'
        });
    }
}


// ============================================
// STAT POINT DISTRIBUTION (Pokemon)
// ============================================
// ── Custom EVs: orçamento (Potencial + Treinamento) e distribuição ──
const EV_STATS = [
    ['HP', 'HP'], ['ATK', 'Ataque'], ['DEF', 'Defesa'],
    ['SPA', 'Atq. Esp.'], ['SPD', 'Def. Esp.'], ['SPE', 'Velocidade'],
];

function pokePointsBudget(poke) {
    const [cur, tot] = BattleMath.parseEvolutionStage(poke.evolutionStage);
    return BattleMath.pointsBudget(
        poke.level || 1, cur, tot,
        poke.potential_evo_bonus || 0, poke.potential_special || 0, poke.training_bonus || 0);
}

function renderPokeStatPoints(poke) {
    const box = document.getElementById('poke-stat-distribute');
    const bd = document.getElementById('poke-points-breakdown');
    if (!box) return;
    if (!poke.training) poke.training = {};
    const [cur, tot] = BattleMath.parseEvolutionStage(poke.evolutionStage);
    const potential = BattleMath.potentialPoints(
        poke.level || 1, poke.potential_evo_bonus || 0, poke.potential_special || 0);
    const trainTotal = BattleMath.trainingPoints(
        poke.level || 1, cur, tot, poke.training_bonus || 0);
    const budget = potential + trainTotal;
    const spent = BattleMath.trainingSpent(poke.training);
    const avail = Math.max(0, budget - spent);
    poke.statPointsAvailable = avail;

    if (bd) bd.innerHTML =
        `⭐ <strong>Potencial</strong>: ${potential} `
        + `<span style="opacity:.7">(⌊${poke.level||1}/2⌋=${Math.floor((poke.level||1)/2)}`
        + `${poke.potential_evo_bonus ? ' + evolução '+poke.potential_evo_bonus : ''}`
        + `${poke.potential_special ? ' + mestre '+poke.potential_special : ''})</span><br>`
        + `🏋️ <strong>Treinamento</strong>: ${trainTotal} `
        + `<span style="opacity:.7">(estágio ${cur}/${tot}${poke.training_bonus ? ' + mestre '+poke.training_bonus : ''})</span><br>`
        + `💰 <strong>Orçamento</strong>: ${budget} · Gasto: ${spent} · `
        + `<strong style="color:var(--accent)">Disponível: ${avail}</strong>`;

    box.innerHTML = EV_STATS.map(([key, label]) => {
        const n = poke.training[key] || 0;
        const cost = BattleMath.nextPointCost(n);
        const locked = BattleMath.statTierLocked(key, poke.training);
        const canUp = !locked && avail >= cost;
        const lockHint = locked ? ` title="Travado: +${n} é múltiplo de 5. Outro stat precisa alcançar +${n}."` : '';
        return `<div class="ev-row">
            <span class="ev-label">${label}</span>
            <button type="button" class="ev-btn" onclick="distributeStat('${key}',-1)" ${n <= 0 ? 'disabled' : ''}>−</button>
            <span class="ev-val">+${n}</span>
            <button type="button" class="ev-btn"${lockHint} onclick="distributeStat('${key}',1)" ${canUp ? '' : 'disabled'}>+</button>
            <span class="ev-cost">${locked ? '🔒' : 'próx: ' + cost + 'pt'}</span>
        </div>`;
    }).join('');
}

function distributeStat(stat, delta = 1) {
    const slot = window._editingPokeSlot;
    if (slot === undefined || slot === null) return;
    const poke = playerTeam[slot];
    if (!poke) return;
    if (!poke.training) poke.training = {};
    const n = poke.training[stat] || 0;

    if (delta > 0) {
        if (BattleMath.statTierLocked(stat, poke.training)) {
            alert(`🔒 ${stat} está em +${n} (múltiplo de 5). Suba outro stat até +${n} para continuar.`);
            return;
        }
        const budget = pokePointsBudget(poke);
        const avail = budget - BattleMath.trainingSpent(poke.training);
        if (avail < BattleMath.nextPointCost(n)) {
            alert('Sem pontos suficientes para o próximo ponto deste stat!');
            return;
        }
        poke.training[stat] = n + 1;
    } else {
        if (n <= 0) return;
        poke.training[stat] = n - 1;
    }

    renderPokeStatPoints(poke);
    renderStatBars(poke);
    saveTeam();
}

// ============================================
// TRAINER LEVEL UP REWARDS
// ============================================
// Trainer gains points per level based on Pokemon 5e rules:
// Each level: +1 to one attribute OR +1 proficiency
// Every 4 levels (4, 8, 12, 16, 20): +2 to attributes (Ability Score Improvement)
const TRAINER_LEVEL_REWARDS = {
    // Regular levels give 1 feature/choice, ASI levels give stat points
    4: { stat_points: 2, description: 'Melhoria de Atributo: +2 em stats (distribuir)' },
    8: { stat_points: 2, description: 'Melhoria de Atributo: +2 em stats' },
    12: { stat_points: 2, description: 'Melhoria de Atributo: +2 em stats' },
    16: { stat_points: 2, description: 'Melhoria de Atributo: +2 em stats' },
    19: { stat_points: 2, description: 'Melhoria de Atributo: +2 em stats' },
    20: { stat_points: 2, description: 'Melhoria de Atributo: +2 em stats (nível máximo!)' }
};

// Check if trainer has undistributed points on page load
document.addEventListener('DOMContentLoaded', () => {
    const trainerLevel = TRAINER_DATA.level || 1;
    const usedPoints = TRAINER_DATA.trainerStatPointsUsed || 0;
    
    // Calculate total points available at current level
    let totalPoints = 0;
    for (const [lv, reward] of Object.entries(TRAINER_LEVEL_REWARDS)) {
        if (parseInt(lv) <= trainerLevel) {
            totalPoints += reward.stat_points;
        }
    }
    
    const available = totalPoints - usedPoints;
    if (available > 0) {
        // Show notification
        const trainerSection = document.getElementById('tab-trainer');
        if (trainerSection) {
            const notice = document.createElement('div');
            notice.id = 'trainer-points-notice';
            notice.style.cssText = 'background:var(--accent);color:var(--dark);padding:0.75rem 1rem;border-radius:var(--radius);margin-bottom:1rem;font-weight:bold;text-align:center;';
            notice.innerHTML = `⬆️ Você tem <strong>${available}</strong> ponto(s) de atributo para distribuir! Clique nos + abaixo dos atributos.`;
            trainerSection.insertBefore(notice, trainerSection.firstChild.nextSibling);
            
            // Add +1 buttons to trainer attributes
            document.querySelectorAll('.attr-box').forEach(box => {
                const label = box.querySelector('label')?.textContent?.trim();
                const statMap = {
                    '❤️ VÍNCULO': 'vinculo', '♟️ TÁTICA': 'tatica',
                    '📖 CONHEC.': 'conhecimento', '🏃 AGILIDADE': 'agilidade',
                    '👑 INFLUÊNCIA': 'influencia', '🔥 DETERM.': 'determinacao'
                };
                const statKey = statMap[label];
                if (statKey && !box.querySelector('.trainer-stat-btn')) {
                    const btn = document.createElement('button');
                    btn.className = 'btn btn-sm btn-success trainer-stat-btn';
                    btn.style.cssText = 'margin-top:0.3rem;width:100%;';
                    btn.textContent = '+1';
                    btn.onclick = () => distributeTrainerStat(statKey, label);
                    box.appendChild(btn);
                }
            });
        }
    }
});

function distributeTrainerStat(statKey, label) {
    const trainerLevel = TRAINER_DATA.level || 1;
    const usedPoints = TRAINER_DATA.trainerStatPointsUsed || 0;
    
    let totalPoints = 0;
    for (const [lv, reward] of Object.entries(TRAINER_LEVEL_REWARDS)) {
        if (parseInt(lv) <= trainerLevel) totalPoints += reward.stat_points;
    }
    
    const available = totalPoints - usedPoints;
    if (available <= 0) {
        alert('Sem pontos disponíveis!');
        return;
    }
    
    // Apply
    const input = document.getElementById(`trainer-${statKey}`);
    const current = parseInt(input.value) || 10;
    input.value = current + 1;
    TRAINER_DATA[statKey] = current + 1;
    TRAINER_DATA.trainerStatPointsUsed = usedPoints + 1;
    
    // Update modifier display
    updateModifiers();
    
    // Update notice
    const newAvailable = available - 1;
    const notice = document.getElementById('trainer-points-notice');
    if (newAvailable <= 0) {
        if (notice) notice.remove();
        document.querySelectorAll('.trainer-stat-btn').forEach(b => b.remove());
    } else {
        if (notice) notice.innerHTML = `⬆️ Você tem <strong>${newAvailable}</strong> ponto(s) de atributo para distribuir!`;
    }
    
    // Save
    saveTrainerData();
}


// ============================================
// POSTURA DEFENSIVA (substitui o sistema de esquiva)
// 1 Padrão (Def/Sp.Def ×1.0) · 2 Velocidade (SPE ×1.25) · 3 Contra-ataque (Atk/Sp.Atk ×1.5)
// ============================================
window.playerDefenseMode = 1;
window.playerDodging = false;   // legado — não usado no sistema v2

// v3: posturas defensivas APOSENTADAS — a agência defensiva agora é a
// Resistência (d20 do defensor a cada golpe recebido). O botão some.
function cycleDefenseMode() { /* aposentado no v3 */ }

function updateDefenseModeButton() {
    const btn = document.getElementById('btn-dodge');
    if (btn) btn.classList.add('hidden');
}

socket.on('defense_mode_set', (d) => {
    if (d.side === 'player') {
        window.playerDefenseMode = d.mode;
        updateDefenseModeButton();
    }
});

// ============================================
// STAT MIGRATION HELPER (convert old STR/DEX/CON/INT/WIS/CHA to ATK/DEF/SPA/SPD/SPE/HP)
// ============================================
function migrateStats(stats) {
    if (!stats) return { ATK: 10, DEF: 10, SPA: 10, SPD: 10, SPE: 10, HP: 10 };
    // If already has new format, return as-is
    if (stats.ATK !== undefined) return stats;
    // Convert from old format
    return {
        ATK: stats.STR || 10,
        DEF: stats.CON || 10,
        SPA: stats.INT || 10,
        SPD: stats.WIS || 10,
        SPE: stats.DEX || 10,
        HP: stats.CON || 10
    };
}

// ============================================================
// SPECIAL EVOLUTIONS (Stone / Friendship / Trade)
// ============================================================

// Evolution stones and trade items — for bag filtering
const EVOLUTION_STONES = new Set([
    'fire stone','water stone','thunder stone','leaf stone',
    'moon stone','sun stone','shiny stone','dusk stone',
    'dawn stone','ice stone',
    "king's rock",'metal coat','dragon scale','up-grade',
    'dubious disc','reaper cloth','protector','electirizer',
    'magmarizer','prism scale'
]);

function openUseStoneModal(pokemonIdx) {
    const poke = playerTeam[pokemonIdx];
    if (!poke) return;

    // Filter bag for evolution items
    const stoneItems = (window.bagItems || []).filter(item =>
        item.qty > 0 && EVOLUTION_STONES.has((item.name || '').toLowerCase())
    );

    if (!stoneItems.length) {
        alert('Você não tem pedras de evolução na bolsa.\nPedras: Fire Stone, Water Stone, Thunder Stone, Leaf Stone, Moon Stone, Sun Stone, Shiny Stone, Dusk Stone, Dawn Stone, Ice Stone — e itens de trade como Metal Coat, King\'s Rock, etc.');
        return;
    }

    const options = stoneItems.map((item, j) =>
        `<button class="btn btn-secondary" style="margin:0.25rem;" onclick="applyEvolutionStone(${pokemonIdx},'${item.name.replace(/'/g,"\\'")}')">
            ${item.name} (${item.qty}x)
        </button>`
    ).join('');

    // Simple inline modal using a floating div
    const existing = document.getElementById('stone-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'stone-modal';
    modal.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:9999;background:var(--card-bg);border:2px solid var(--accent);border-radius:var(--radius);padding:1.5rem;min-width:280px;max-width:400px;box-shadow:0 8px 32px rgba(0,0,0,0.5)';
    modal.innerHTML = `
        <h3 style="margin-bottom:1rem;">💎 Usar Pedra em ${poke.nickname || poke.name}</h3>
        <p style="color:var(--muted);font-size:0.9rem;margin-bottom:1rem;">Escolha uma pedra da bolsa:</p>
        <div style="display:flex;flex-wrap:wrap;gap:0.25rem;">${options}</div>
        <div style="margin-top:1rem;text-align:right;">
            <button class="btn btn-sm btn-danger" onclick="document.getElementById('stone-modal').remove()">Fechar</button>
        </div>`;
    document.body.appendChild(modal);
}

async function applyEvolutionStone(pokemonIdx, itemName) {
    document.getElementById('stone-modal')?.remove();
    const poke = playerTeam[pokemonIdx];

    const res = await fetch('/player/use-stone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pokemon_idx: pokemonIdx, item_name: itemName })
    });
    const data = await res.json();

    if (!res.ok || data.error) {
        showNotification(data.error || 'Não foi possível evoluir.', 'error');
        return;
    }

    // Update local team (a animação chega pelo broadcast 'evolution_focus')
    playerTeam[pokemonIdx] = data.pokemon;
    // Remove stone from bag
    const bagEntry = (window.bagItems || []).find(i => i.name?.toLowerCase() === itemName.toLowerCase());
    if (bagEntry) bagEntry.qty = Math.max(0, (bagEntry.qty || 1) - 1);
    refreshTeamDisplay();
}

// ============================================================
// EVOLUTION FOCUS & MOVE DICE UPGRADE
// ============================================================

// Foco de evolução: TODAS as telas da mesa recebem e rodam o overlay
// (showEvolutionFocus em app.js). O dono também recarrega o time.
socket.on('evolution_focus', (data) => {
    queueEvolutionFocus(data);
    if (String(data.player_id) === String(window.CURRENT_USER_ID)) {
        fetch('/player/team-data').then(r => r.json()).then(team => {
            if (team && team.length) {
                playerTeam.length = 0;
                team.forEach(p => playerTeam.push(p));
                refreshTeamDisplay();
            }
        }).catch(() => {});
    }
});

function checkMoveDiceUpgrades(poke, oldLevel, newLevel) {
    const pokeName = poke.nickname || poke.name;
    for (const moveName of (poke.moves || [])) {
        const m = MOVES_CACHE[moveName];
        if (!m || !m.higherLevels) continue;
        const lvMatches = [...m.higherLevels.matchAll(/(\d+d\d+)\s+no\s+n[ií]vel\s+(\d+)/gi)];
        for (const lm of lvMatches) {
            const threshold = parseInt(lm[2]) * 5; // trainer lv → pokemon lv
            if (oldLevel < threshold && newLevel >= threshold) {
                const msg = `🎲 <strong>${pokeName}</strong> — <strong>${moveName}</strong> evoluiu para <strong>${lm[1]}</strong>!`;
                // Show in battle log if in battle, else notification
                if (document.getElementById('battle-log-full')) addBattleLog(msg);
                else showNotification(`${pokeName}: ${moveName} → ${lm[1]}`, 'success');
            }
        }
    }
}

async function checkServerEvolution(slotIdx) {
    try {
        const res  = await fetch('/player/level-evolve', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ slot: slotIdx })
        });
        const data = await res.json();
        if (!data.evolved) return;
        // Update local team (a animação chega pelo broadcast 'evolution_focus')
        playerTeam[slotIdx] = data.pokemon;
        refreshTeamDisplay();
    } catch(e) { console.error('Evolution check failed', e); }
}

// ============================================================
// PC / BOX STORAGE
// ============================================================

let pcBoxData   = [];
let pcItemsData = [];

async function loadPC() {
    try {
        const [pcRes, itemsRes] = await Promise.all([fetch('/player/pc'), fetch('/player/pc/items')]);
        pcBoxData   = await pcRes.json();
        pcItemsData = await itemsRes.json();
        renderPC();
    } catch(e) { console.error('loadPC', e); }
}

function renderPC() {
    const team    = playerTeam;
    const box     = pcBoxData;
    const teamEl  = document.getElementById('pc-team-list');
    const boxEl   = document.getElementById('pc-box-list');
    const teamCnt = document.getElementById('pc-team-count');
    const boxCnt  = document.getElementById('pc-box-count');
    const emptyEl = document.getElementById('pc-box-empty');
    if (!teamEl || !boxEl) return;

    if (teamCnt) teamCnt.textContent = team.length;
    if (boxCnt)  boxCnt.textContent  = box.length;
    const itemsCntEl = document.getElementById('pc-items-count');
    if (itemsCntEl) itemsCntEl.textContent = pcItemsData.reduce((s, i) => s + (i.qty || 1), 0);

    teamEl.innerHTML = team.map((p, i) => pcPokemonCard(p, i, 'team')).join('');

    if (!box.length) {
        boxEl.innerHTML = '';
        if (emptyEl) emptyEl.style.display = 'block';
    } else {
        if (emptyEl) emptyEl.style.display = 'none';
        boxEl.innerHTML = box.map((p, i) => pcPokemonCard(p, i, 'box')).join('');
    }
}

function pcPokemonCard(p, idx, source) {
    const hpPct   = p.maxHp ? Math.round((p.currentHp / p.maxHp) * 100) : 100;
    const hpColor = hpPct > 50 ? '#4caf50' : hpPct > 20 ? '#ff9800' : '#f44336';
    const typeHtml = (p.types || []).map(t => `<span class="type-badge type-${t.toLowerCase()}">${t}</span>`).join('');
    const name    = p.nickname || p.name;

    const actionBtn = source === 'team'
        ? `<button class="btn btn-sm btn-secondary" onclick="pcDeposit(${idx})" ${playerTeam.length <= 1 ? 'disabled title="Último Pokémon!"' : ''}>→ PC</button>`
        : `<button class="btn btn-sm btn-primary" onclick="pcWithdraw(${idx})" ${playerTeam.length >= 6 ? 'disabled title="Time cheio!"' : ''}>← Time</button>`;

    const swapBtn = source === 'box' && playerTeam.length > 0
        ? `<button class="btn btn-sm btn-secondary" onclick="openSwapModal(${idx})" title="Trocar direto com um do time">⇄</button>`
        : '';

    // 🕊️ soltar (só do PC): remoção permanente, com confirmação pelo nome
    const releaseBtn = source === 'box'
        ? `<button class="btn btn-sm btn-danger" onclick="pcRelease(${idx})" title="Soltar na natureza (permanente)">🕊️</button>`
        : '';

    return `<div style="display:flex;align-items:center;gap:0.75rem;padding:0.5rem 0.75rem;background:var(--darker);border-radius:var(--radius);">
        <img src="${getPokemonSpriteUrl(p.number||0, p.is_shiny)}" style="width:40px;height:40px;object-fit:contain;">
        <div style="flex:1;min-width:0;">
            <div style="font-weight:bold;font-size:0.9rem;">${name} <span style="color:var(--muted);font-size:0.8rem;">Nv.${p.level}</span></div>
            <div style="display:flex;gap:0.25rem;flex-wrap:wrap;margin:0.1rem 0;">${typeHtml}</div>
            <div style="height:5px;background:var(--border);border-radius:3px;overflow:hidden;margin-top:2px;">
                <div style="width:${hpPct}%;height:100%;background:${hpColor};"></div>
            </div>
            <div style="font-size:0.75rem;color:var(--muted);">HP ${p.currentHp}/${p.maxHp}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:0.25rem;">${actionBtn}${swapBtn}${releaseBtn}</div>
    </div>`;
}

// 🕊️ Soltar do PC: permanente — confirmação exige digitar o nome
async function pcRelease(idx) {
    const p = pcBoxData[idx];
    if (!p) return;
    const nm = p.nickname || p.name;
    const typed = prompt(`🕊️ Soltar ${nm} (Nv.${p.level}) na natureza?\n` +
                         `Isso é PERMANENTE — não dá para desfazer.\n\n` +
                         `Digite o nome dele para confirmar:`, '');
    if (typed === null) return;
    if (typed.trim().toLowerCase() !== nm.toLowerCase()) {
        showNotification('Nome não confere — soltura cancelada.', 'info');
        return;
    }
    try {
        const r = await fetch('/player/pc/release', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pc_idx: idx })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) { showNotification(`❌ ${d.error || 'Falha ao soltar'}`, 'error'); return; }
        pcBoxData = d.pc || [];
        renderPC();
        showNotification(d.message || `🕊️ ${nm} foi solto na natureza.`, 'success');
    } catch (e) { showNotification('❌ Erro de conexão.', 'error'); }
}

async function pcDeposit(teamIdx) {
    if (playerTeam.length <= 1) { showNotification('Não pode depositar o último Pokémon!', 'error'); return; }
    const res  = await fetch('/player/pc/deposit', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ team_idx: teamIdx })
    });
    const data = await res.json();
    if (data.error) { showNotification(data.error, 'error'); return; }
    // Sync local state
    playerTeam.length = 0; data.team.forEach(p => playerTeam.push(p));
    pcBoxData = data.pc;
    renderPC();
    refreshTeamDisplay();
}

async function pcWithdraw(pcIdx) {
    if (playerTeam.length >= 6) { showNotification('Time cheio! Deposite um Pokémon primeiro.', 'error'); return; }
    const res  = await fetch('/player/pc/withdraw', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ pc_idx: pcIdx })
    });
    const data = await res.json();
    if (data.error) { showNotification(data.error, 'error'); return; }
    playerTeam.length = 0; data.team.forEach(p => playerTeam.push(p));
    pcBoxData = data.pc;
    renderPC();
    refreshTeamDisplay();
}

function openSwapModal(pcIdx) {
    const existing = document.getElementById('swap-modal');
    if (existing) existing.remove();

    const pcPoke = pcBoxData[pcIdx];
    const options = playerTeam.map((p, i) => {
        const name = p.nickname || p.name;
        return `<button class="btn btn-secondary" style="margin:0.2rem;width:100%;text-align:left;"
                    onclick="pcSwap(${i},${pcIdx})">
                    ${name} Nv.${p.level} (HP ${p.currentHp}/${p.maxHp})
                </button>`;
    }).join('');

    const modal = document.createElement('div');
    modal.id = 'swap-modal';
    modal.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:9999;background:var(--card-bg);border:2px solid var(--accent);border-radius:var(--radius);padding:1.5rem;min-width:280px;max-width:360px;box-shadow:0 8px 32px rgba(0,0,0,0.5)';
    modal.innerHTML = `
        <h3 style="margin-bottom:0.75rem;">⇄ Trocar com ${pcPoke.nickname||pcPoke.name}</h3>
        <p style="color:var(--muted);font-size:0.85rem;margin-bottom:0.75rem;">Escolha qual Pokémon do time sai:</p>
        <div>${options}</div>
        <div style="margin-top:1rem;text-align:right;">
            <button class="btn btn-sm btn-danger" onclick="document.getElementById('swap-modal').remove()">Cancelar</button>
        </div>`;
    document.body.appendChild(modal);
}

async function pcSwap(teamIdx, pcIdx) {
    document.getElementById('swap-modal')?.remove();
    const res  = await fetch('/player/pc/swap', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ team_idx: teamIdx, pc_idx: pcIdx })
    });
    const data = await res.json();
    if (data.error) { showNotification(data.error, 'error'); return; }
    playerTeam.length = 0; data.team.forEach(p => playerTeam.push(p));
    pcBoxData = data.pc;
    renderPC();
    refreshTeamDisplay();
    showNotification('Pokémon trocado!', 'success');
}

// Load PC when tab is opened
document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('[data-tab="pc"]')?.addEventListener('click', loadPC);
});

// ============================================================
// PC — ITEM STORAGE
// ============================================================
let _currentPcView = 'pokemon';

function showPcView(view) {
    _currentPcView = view;
    document.getElementById('pc-view-pokemon').style.display = view === 'pokemon' ? '' : 'none';
    document.getElementById('pc-view-items').style.display   = view === 'items'   ? '' : 'none';
    document.getElementById('pc-view-pokemon-btn').className = view === 'pokemon' ? 'btn btn-primary' : 'btn btn-secondary';
    document.getElementById('pc-view-items-btn').className   = view === 'items'   ? 'btn btn-primary' : 'btn btn-secondary';
    if (view === 'items') renderPcItems();
}

function renderPcItems() {
    const bag     = TRAINER_DATA.bag || [];
    const bagEl   = document.getElementById('pc-bag-list');
    const itemsEl = document.getElementById('pc-items-list');
    const bagEmp  = document.getElementById('pc-bag-empty');
    const itmEmp  = document.getElementById('pc-items-empty');
    if (!bagEl || !itemsEl) return;

    const bagItems = bag.filter(b => b && typeof b === 'object' && b.name);
    bagEl.innerHTML = bagItems.map(item => `
        <div style="display:flex;align-items:center;gap:0.5rem;padding:0.4rem 0.6rem;background:var(--darker);border-radius:var(--radius);">
            <span style="flex:1;font-size:0.9rem;">${item.name} <span style="color:var(--muted)">×${item.qty||1}</span></span>
            <input type="number" min="1" max="${item.qty||1}" value="1" id="bag-deposit-qty-${item.name.replace(/\s/g,'_')}" style="width:50px;font-size:0.8rem;padding:0.2rem;">
            <button class="btn btn-sm btn-secondary" onclick="pcDepositItem('${item.name.replace(/'/g,"\\'")}')">→ PC</button>
        </div>`).join('');
    if (bagEmp) bagEmp.style.display = bagItems.length ? 'none' : 'block';

    itemsEl.innerHTML = pcItemsData.map(item => `
        <div style="display:flex;align-items:center;gap:0.5rem;padding:0.4rem 0.6rem;background:var(--darker);border-radius:var(--radius);">
            <span style="flex:1;font-size:0.9rem;">${item.name} <span style="color:var(--muted)">×${item.qty||1}</span></span>
            <input type="number" min="1" max="${item.qty||1}" value="1" id="pc-withdraw-qty-${item.name.replace(/\s/g,'_')}" style="width:50px;font-size:0.8rem;padding:0.2rem;">
            <button class="btn btn-sm btn-primary" onclick="pcWithdrawItem('${item.name.replace(/'/g,"\\'")}')">← Bolsa</button>
        </div>`).join('');
    if (itmEmp) itmEmp.style.display = pcItemsData.length ? 'none' : 'block';

    const total = pcItemsData.reduce((s, i) => s + (i.qty || 1), 0);
    const cntEl = document.getElementById('pc-items-count');
    if (cntEl) cntEl.textContent = total;
}

async function pcDepositItem(itemName) {
    const key = itemName.replace(/\s/g,'_');
    const qty = parseInt(document.getElementById(`bag-deposit-qty-${key}`)?.value || 1);
    const res  = await fetch('/player/pc/items/deposit', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ item_name: itemName, qty })
    });
    const data = await res.json();
    if (data.error) { showNotification(data.error, 'error'); return; }
    TRAINER_DATA.bag = data.bag;
    pcItemsData = data.pc_items;
    renderPcItems();
    showNotification(`${qty}x ${itemName} depositado no PC.`, 'success');
}

async function pcWithdrawItem(itemName) {
    const key = itemName.replace(/\s/g,'_');
    const qty = parseInt(document.getElementById(`pc-withdraw-qty-${key}`)?.value || 1);
    const res  = await fetch('/player/pc/items/withdraw', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ item_name: itemName, qty })
    });
    const data = await res.json();
    if (data.error) { showNotification(data.error, 'error'); return; }
    TRAINER_DATA.bag = data.bag;
    pcItemsData = data.pc_items;
    renderPcItems();
    showNotification(`${qty}x ${itemName} retirado do PC.`, 'success');
}

// ============================================================
// POKÉMART / SHOP
// ============================================================
let _shopCatalog = [];
let _shopFilter  = '';
let _shopMode    = 'buy'; // 'buy' | 'sell'

// CHA modifier mirror of backend _cha_modifier()
function _chaModifier(cha) {
    const delta = Math.max(-9, Math.min(10, (cha || 10) - 10));
    const buyMult  = Math.max(0.80, 1.0 - delta * 0.02);
    const sellMult = Math.min(0.70, 0.50 + delta * 0.02);
    return { buyMult, sellMult };
}

function _chaPrice(basePrice, mode) {
    const cha = TRAINER_DATA.influencia ?? TRAINER_DATA.cha ?? 10;
    const { buyMult, sellMult } = _chaModifier(cha);
    if (mode === 'buy')  return Math.max(1, Math.round(basePrice * buyMult));
    if (mode === 'sell') return Math.max(1, Math.round(basePrice * sellMult));
    return basePrice;
}

async function loadShop() {
    if (_shopCatalog.length) { renderShop(); return; }
    try {
        const res = await fetch('/api/shop');
        _shopCatalog = await res.json();
        renderShop();
    } catch(e) { console.error('loadShop', e); }
}

function filterShop(cat) {
    _shopFilter = cat;
    renderShop();
}

function setShopMode(mode) {
    _shopMode = mode;
    document.getElementById('shop-tab-buy')?.classList.toggle('btn-primary', mode === 'buy');
    document.getElementById('shop-tab-buy')?.classList.toggle('btn-secondary', mode !== 'buy');
    document.getElementById('shop-tab-sell')?.classList.toggle('btn-primary', mode === 'sell');
    document.getElementById('shop-tab-sell')?.classList.toggle('btn-secondary', mode !== 'sell');
    const filterBar = document.getElementById('shop-filter-bar');
    if (filterBar) filterBar.style.display = mode === 'sell' ? 'none' : 'flex';
    renderShop();
}

function renderShop() {
    const moneyEl = document.getElementById('shop-money-display');
    if (moneyEl) moneyEl.textContent = (TRAINER_DATA.money || 0).toLocaleString('pt-BR');

    const cha = TRAINER_DATA.influencia ?? TRAINER_DATA.cha ?? 10;
    const { buyMult, sellMult } = _chaModifier(cha);
    const chaEl = document.getElementById('shop-cha-info');
    if (chaEl) {
        const buyPct  = Math.round((1 - buyMult)  * 100);
        const sellPct = Math.round(sellMult * 100);
        const buyTxt  = buyPct > 0 ? `<span style="color:#4caf50">-${buyPct}% compra</span>` :
                        buyPct < 0 ? `<span style="color:#e53935">+${Math.abs(buyPct)}% compra</span>` : 'preço normal';
        const sellTxt = `vende a <span style="color:${sellPct > 50 ? '#4caf50' : '#e53935'}">${sellPct}%</span> do valor`;
        chaEl.innerHTML = `👑 Influência ${cha} — ${buyTxt}, ${sellTxt}`;
    }

    const grid = document.getElementById('shop-grid');
    if (!grid) return;

    if (_shopMode === 'sell') {
        renderSellGrid(grid);
        return;
    }

    const catColors = { pokeball:'#e53935', medicine:'#4caf50', battle:'#ff9800', evo_stone:'#9c27b0', held:'#2196f3', special:'#ffb300' };
    const list = _shopFilter ? _shopCatalog.filter(i => i.category === _shopFilter) : _shopCatalog;

    grid.innerHTML = list.map(item => {
        const realPrice = _chaPrice(item.price, 'buy');
        const discounted = realPrice < item.price;
        const canAfford = (TRAINER_DATA.money || 0) >= realPrice;
        const color = catColors[item.category] || 'var(--accent)';
        const priceHtml = discounted
            ? `<span style="text-decoration:line-through;opacity:0.5;font-size:0.8rem;">₽${item.price.toLocaleString('pt-BR')}</span>
               <span style="color:#4caf50;font-weight:bold;"> ₽${realPrice.toLocaleString('pt-BR')}</span>`
            : realPrice > item.price
            ? `<span style="text-decoration:line-through;opacity:0.5;font-size:0.8rem;">₽${item.price.toLocaleString('pt-BR')}</span>
               <span style="color:#e53935;font-weight:bold;"> ₽${realPrice.toLocaleString('pt-BR')}</span>`
            : `<span style="color:${color};font-weight:bold;">₽${item.price.toLocaleString('pt-BR')}</span>`;
        return `<div class="card" style="border-left:4px solid ${color};padding:0.75rem;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.3rem;">
                <strong style="font-size:0.95rem;">${item.name}</strong>
                <span style="white-space:nowrap;">${priceHtml}</span>
            </div>
            <p style="color:var(--muted);font-size:0.8rem;margin:0 0 0.5rem;">${item.description}</p>
            <div style="display:flex;align-items:center;gap:0.4rem;">
                <input type="number" id="shop-qty-${item.id}" value="1" min="1" max="99"
                       style="width:55px;font-size:0.85rem;padding:0.25rem 0.4rem;">
                <button class="btn btn-sm ${canAfford ? 'btn-primary' : 'btn-secondary'}"
                        onclick="buyItem('${item.id}')" ${canAfford ? '' : 'style="opacity:0.5;"'}>
                    🛒 Comprar
                </button>
            </div>
        </div>`;
    }).join('');
}

function renderSellGrid(grid) {
    const bag = (TRAINER_DATA.bag || []).filter(b => b && (b.qty || 0) > 0);
    if (!bag.length) {
        grid.innerHTML = '<p style="color:var(--muted);text-align:center;padding:2rem;">Bolsa vazia — nada para vender.</p>';
        return;
    }
    grid.innerHTML = bag.map((item, idx) => {
        const catalog = _shopCatalog.find(c => c.name.toLowerCase() === item.name.toLowerCase());
        const basePrice = catalog ? catalog.price : 0;
        const sellPrice = basePrice ? _chaPrice(basePrice, 'sell') : 0;
        const priceHtml = sellPrice
            ? `<span style="color:#4caf50;font-weight:bold;">₽${sellPrice.toLocaleString('pt-BR')}/un</span>`
            : `<span style="color:var(--muted);font-size:0.8rem;">Não vendável</span>`;
        return `<div class="card" style="border-left:4px solid #4caf50;padding:0.75rem;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.3rem;">
                <strong style="font-size:0.95rem;">${item.name}</strong>
                ${priceHtml}
            </div>
            <p style="color:var(--muted);font-size:0.8rem;margin:0 0 0.5rem;">Qtd na bolsa: <strong>${item.qty}</strong></p>
            ${sellPrice ? `<div style="display:flex;align-items:center;gap:0.4rem;">
                <input type="number" id="sell-qty-${idx}" value="1" min="1" max="${item.qty}"
                       style="width:55px;font-size:0.85rem;padding:0.25rem 0.4rem;">
                <button class="btn btn-sm btn-primary" onclick="sellItem('${item.name}', ${idx})">
                    💰 Vender
                </button>
            </div>` : ''}
        </div>`;
    }).join('');
}

async function buyItem(itemId) {
    const qty = parseInt(document.getElementById(`shop-qty-${itemId}`)?.value || 1);
    const item = _shopCatalog.find(i => i.id === itemId);
    if (!item) return;
    const unitPrice = _chaPrice(item.price, 'buy');
    const total = unitPrice * qty;
    if (!confirm(`Comprar ${qty}x ${item.name} por ₽${total.toLocaleString('pt-BR')}?`)) return;

    const res = await fetch('/api/shop/buy', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ item_id: itemId, qty })
    });
    const data = await res.json();
    if (data.error) { showNotification(data.error, 'error'); return; }

    TRAINER_DATA.money = data.money_left;
    const existing = (TRAINER_DATA.bag || []).find(b => b && b.name?.toLowerCase() === item.name.toLowerCase());
    if (existing) {
        existing.qty = (existing.qty || 1) + qty;
    } else {
        if (!TRAINER_DATA.bag) TRAINER_DATA.bag = [];
        TRAINER_DATA.bag.push({ name: item.name, qty, description: item.description });
    }
    // mantém window.bagItems em sincronia (usado pela caçada/pokébola/energy drink)
    const wexisting = (window.bagItems || []).find(b => b && (b.name || '').toLowerCase() === item.name.toLowerCase());
    if (wexisting) wexisting.qty = (wexisting.qty || 1) + qty;
    else { if (!window.bagItems) window.bagItems = []; window.bagItems.push({ name: item.name, qty, file: nameToFile(item.name) }); }
    refreshEnergyDrinkBtn();
    renderShop();
    try { renderBagGrid(); } catch(e) {}   // a bolsa mostra a compra na hora
    const chaMsg = data.cha_bonus ? ` (bônus CHA!)` : '';
    showNotification(`✅ ${qty}x ${item.name} comprado por ₽${(data.unit_price * qty).toLocaleString('pt-BR')}${chaMsg}`, 'success');
}

async function sellItem(itemName, bagIdx) {
    const qty = parseInt(document.getElementById(`sell-qty-${bagIdx}`)?.value || 1);
    const bagItem = (TRAINER_DATA.bag || []).find(b => b && b.name?.toLowerCase() === itemName.toLowerCase());
    if (!bagItem || qty < 1 || qty > (bagItem.qty || 0)) { showNotification('Quantidade inválida', 'error'); return; }

    const catalog = _shopCatalog.find(c => c.name.toLowerCase() === itemName.toLowerCase());
    const previewPrice = catalog ? _chaPrice(catalog.price, 'sell') * qty : '?';
    if (!confirm(`Vender ${qty}x ${itemName} por ₽${typeof previewPrice === 'number' ? previewPrice.toLocaleString('pt-BR') : previewPrice}?`)) return;

    const res = await fetch('/api/shop/sell', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ item_name: itemName, qty })
    });
    const data = await res.json();
    if (data.error) { showNotification(data.error, 'error'); return; }

    TRAINER_DATA.money = data.money;
    // Update local bag
    bagItem.qty -= qty;
    if (bagItem.qty <= 0) {
        const idx = TRAINER_DATA.bag.indexOf(bagItem);
        if (idx !== -1) TRAINER_DATA.bag.splice(idx, 1);
    }
    renderShop();
    const chaMsg = data.cha_bonus ? ` (bônus CHA!)` : '';
    showNotification(`💰 Vendeu ${qty}x ${itemName} por ₽${data.total_earned.toLocaleString('pt-BR')}${chaMsg}! Saldo: ₽${data.money.toLocaleString('pt-BR')}`, 'success');
}

document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('[data-tab="shop"]')?.addEventListener('click', loadShop);
});

// ============================================================
// COUNTDOWN TIMER (turno do jogador nas batalhas)
// ============================================================
let _turnTimer = null;
let _turnSeconds = 0;
const TURN_LIMIT = 30;   // segundos para escolher a ação na batalha selvagem

function startTurnCountdown() {
    clearTurnCountdown();
    _turnSeconds = TURN_LIMIT;
    _updateCountdownUI();
    _turnTimer = setInterval(() => {
        _turnSeconds--;
        _updateCountdownUI();
        if (_turnSeconds <= 0) {
            clearTurnCountdown();
            if (battleActive && window.currentTurn === 'player' && !window.wildFainted) {
                addBattleLog(`⏰ <strong>Tempo esgotado! Turno passado automaticamente.</strong>`);
                passTurn();
            }
        }
    }, 1000);
}

function clearTurnCountdown() {
    if (_turnTimer) { clearInterval(_turnTimer); _turnTimer = null; }
    const badge = document.getElementById('scene-round-badge');
    if (badge) badge.style.display = 'none';
}

function _updateCountdownUI() {
    const badge = document.getElementById('scene-round-badge');
    const numEl = document.getElementById('timer-number');
    const ring  = document.getElementById('timer-ring');
    if (!badge) return;

    badge.style.display = 'block';
    const fraction = _turnSeconds / TURN_LIMIT;
    const circumference = 2 * Math.PI * 18; // r=18 → ~113.1
    const offset = circumference * (1 - fraction);
    const color = _turnSeconds <= 5 ? '#f05868' : _turnSeconds <= 10 ? '#d8a010' : '#f8b800';

    if (ring) { ring.style.strokeDashoffset = offset; ring.style.stroke = color; }
    if (numEl) { numEl.textContent = _turnSeconds; numEl.style.color = color; }
}

// Countdown integrado diretamente em updateTurnUI acima

// ============================================================
// GYMS & LEAGUE
// ============================================================

let allGyms = [];
let leagueData = null;

async function loadGyms() {
    try {
        const res = await fetch('/api/gyms');
        allGyms = await res.json();
        renderGyms();
    } catch(e) { console.error('loadGyms', e); }
}

async function loadLeague() {
    try {
        const res = await fetch('/api/league');
        leagueData = await res.json();
        renderLeague();
    } catch(e) { console.error('loadLeague', e); }
}

function renderBadges() {
    const badges = TRAINER_DATA.badges || [];
    const el = document.getElementById('player-badges-display');
    if (!el) return;
    if (!badges.length) {
        el.innerHTML = '<em style="color:var(--muted)">Nenhuma insígnia ainda.</em>';
        return;
    }
    el.innerHTML = badges.map(b => {
        const gym = allGyms.find(g => g.badge_name === b);
        const icon = gym ? gym.badge_icon : '🏅';
        return `<span title="${b}" style="font-size:1.6rem;cursor:default">${icon}</span>
                <span style="font-size:0.8rem;color:var(--muted)">${b}</span>`;
    }).join('');
}

function renderGyms() {
    const el = document.getElementById('gyms-list');
    if (!el) return;
    if (!allGyms.length) {
        el.innerHTML = '<em style="color:var(--muted)">Nenhum ginásio configurado pelo Mestre ainda.</em>';
        renderBadges();
        return;
    }
    const badges = TRAINER_DATA.badges || [];
    const sorted = [...allGyms].sort((a, b) => (a.order || 0) - (b.order || 0));

    el.innerHTML = sorted.map(gym => {
        const conquered = badges.includes(gym.badge_name);
        const reqMet = (gym.required_badges || []).every(b => badges.includes(b));
        const locked = !reqMet && !conquered;

        let statusBadge = '';
        if (conquered)      statusBadge = '<span style="color:#4caf50;font-weight:bold">✅ Conquistado</span>';
        else if (locked)    statusBadge = '<span style="color:#f44336">🔒 Bloqueado</span>';
        else                statusBadge = '<span style="color:#ff9800">⚔️ Disponível</span>';

        const reqText = gym.required_badges?.length
            ? `<div style="font-size:0.8rem;color:var(--muted)">Requer: ${gym.required_badges.join(', ')}</div>` : '';

        const challengeBtn = (!conquered && !locked)
            ? `<button class="btn btn-sm btn-primary" onclick="challengeGym('${gym.id}')">⚔️ Desafiar</button>` : '';

        return `<div style="display:flex;align-items:center;gap:1rem;padding:0.75rem;background:var(--darker);border-radius:var(--radius);${locked?'opacity:0.6':''}">
            <span style="font-size:2rem">${gym.badge_icon || '🏅'}</span>
            <div style="flex:1">
                <div style="font-weight:bold">${gym.name}</div>
                <div style="font-size:0.85rem;color:var(--muted)">Líder: ${gym.leader_name} • Tipo: ${gym.type} • Insígnia: ${gym.badge_name}</div>
                ${reqText}
                ${gym.description ? `<div style="font-size:0.8rem;color:var(--muted)">${gym.description}</div>` : ''}
            </div>
            <div style="text-align:right">
                ${statusBadge}
                <div style="margin-top:0.25rem">${challengeBtn}</div>
            </div>
        </div>`;
    }).join('');

    renderBadges();
    checkLeagueUnlock();
}

function checkLeagueUnlock() {
    const badges = TRAINER_DATA.badges || [];
    const allBadges = allGyms.map(g => g.badge_name);
    const hasAll = allBadges.length > 0 && allBadges.every(b => badges.includes(b));
    const btn = document.getElementById('btn-league-start');
    const msg = document.getElementById('league-status-msg');
    if (btn) btn.classList.toggle('hidden', !hasAll);
    if (msg && hasAll) msg.textContent = 'Você tem todas as insígnias! Está pronto para desafiar a Liga.';
}

function renderLeague() {
    if (!leagueData) return;
    const slots = leagueData.slots || [];
    const run   = leagueData.my_run;
    const slotsEl = document.getElementById('league-slots-display');
    if (slotsEl) {
        if (!slots.length) {
            slotsEl.innerHTML = '<em style="color:var(--muted)">Liga não configurada ainda.</em>';
        } else {
            slotsEl.innerHTML = slots.map((s, i) => {
                const done = run && run.current_slot > i && run.status !== 'failed';
                const isCurrent = run && run.current_slot === i && run.status === 'in_progress';
                const label = s.is_champion ? '👑 Campeão' : `Elite ${i+1}`;
                return `<div style="padding:0.4rem 0.8rem;background:var(--darker);border-radius:var(--radius);font-size:0.85rem;${done?'border:1px solid #4caf50':''}${isCurrent?'border:1px solid #ff9800':''}">
                    ${done ? '✅' : isCurrent ? '⚔️' : '◻️'} ${label}: ${s.leader_name || s.title || `Membro ${i+1}`}
                </div>`;
            }).join('');
        }
    }

    const progress = document.getElementById('league-run-progress');
    const slotLabel = document.getElementById('league-run-slot-label');
    if (run && run.status === 'in_progress' && progress && slotLabel) {
        const cur = slots[run.current_slot];
        slotLabel.textContent = cur ? ` ${cur.title || cur.leader_name || `Membro ${run.current_slot+1}`}` : '';
        progress.classList.remove('hidden');
        document.getElementById('btn-league-start')?.classList.add('hidden');
    }
}

function challengeGym(gymId) {
    socket.emit('gym_challenge', { gym_id: gymId });
}

function startLeagueChallenge() {
    socket.emit('league_challenge_start', {});
}

// Socket handlers for gyms/league
socket.on('gyms_updated', data => {
    allGyms = data.gyms || [];
    renderGyms();
});

socket.on('gym_error', data => {
    showNotification(data.msg || 'Erro no ginásio', 'error');
});

socket.on('gym_challenge_sent', data => {
    showNotification(data.msg, 'info');
});

socket.on('gym_challenge_incoming', data => {
    if (confirm(`${data.challenger_name} quer desafiar seu ginásio "${data.gym_name}"!\nAceitar o desafio?`)) {
        socket.emit('gym_challenge_accept', { gym_id: data.gym_id, challenger_id: data.challenger_id });
    }
});

socket.on('badge_awarded', data => {
    if (!TRAINER_DATA.badges) TRAINER_DATA.badges = [];
    if (!TRAINER_DATA.badges.includes(data.badge)) {
        TRAINER_DATA.badges.push(data.badge);
    }
    renderGyms();
    showNotification(`🏅 Insígnia conquistada: ${data.icon} ${data.badge} (${data.gym_name})`, 'success');
    // Switch to gyms tab to show new badge
    document.querySelector('[data-tab="gyms"]')?.click();
});

socket.on('league_error', data => {
    showNotification(data.msg, 'error');
});

socket.on('league_run_started', data => {
    leagueData = { ...(leagueData || {}), slots: data.slots, my_run: data.run };
    renderLeague();
    showNotification('🌟 Tentativa na Liga iniciada! Boa sorte!', 'info');
});

socket.on('league_next_battle', data => {
    if (leagueData?.my_run) {
        leagueData.my_run.current_slot = data.slot;
    }
    renderLeague();
    const label = data.is_champion ? '👑 Campeão' : data.slot_title;
    showNotification(`✅ Vitória! Próxima batalha: ${label}`, 'success');
});

socket.on('league_victory', data => {
    if (leagueData?.my_run) leagueData.my_run.status = 'completed';
    renderLeague();
    showNotification('🏆🌟 CAMPEÃO DA LIGA! Você venceu todos os membros!', 'success');
    alert('🏆 PARABÉNS! Você se tornou o Campeão da Liga Pokémon!');
});

socket.on('league_failed', data => {
    if (leagueData?.my_run) leagueData.my_run.status = 'failed';
    renderLeague();
    showNotification(`💀 Derrota contra ${data.slot_title}. Tentativa encerrada.`, 'error');
    loadLeague();
});

// Load gyms/league when tab is opened
document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('[data-tab="gyms"]')?.addEventListener('click', () => {
        loadGyms();
        loadLeague();
    });
});

// Auto-migrate team stats on load
document.addEventListener('DOMContentLoaded', () => {
    let migrated = false;
    playerTeam.forEach(poke => {
        if (poke.stats && poke.stats.STR !== undefined && poke.stats.ATK === undefined) {
            poke.stats = migrateStats(poke.stats);
            migrated = true;
        }
    });
    if (migrated) {
        saveTeam();
    }
});

// ============================================
// CALENDÁRIO DO JOGO + CAÇADAS DIÁRIAS (jogador)
// ============================================
function _playerCalDate(cal) {
    return `Dia ${cal.day}, Mês ${cal.month}, Ano ${cal.year}`;
}

async function loadHuntStatus() {
    try {
        const resp = await fetch('/api/hunts/status');
        const data = await resp.json();
        updateHuntCounter(data.used, data.limit);
        const dateEl = document.getElementById('game-date');
        if (dateEl && data.calendar) dateEl.textContent = _playerCalDate(data.calendar);
    } catch(e) {}
}

function renderPlayerEvents(data) {
    const dateEl = document.getElementById('game-date');
    if (dateEl && data.calendar) dateEl.textContent = _playerCalDate(data.calendar);
    const dateBadge = document.getElementById('player-events-date');
    if (dateBadge && data.calendar) dateBadge.textContent = `(hoje: ${_playerCalDate(data.calendar)})`;
    const list = document.getElementById('player-events-list');
    if (!list) return;
    const events = data.events || [];
    if (!events.length) {
        list.innerHTML = '<p class="empty-state">Nenhum evento anunciado.</p>';
        return;
    }
    list.innerHTML = events.map(evt => {
        const du = evt.days_until;
        let badge, style = '';
        if (du === 0) badge = '<span style="background:#e53935;color:#fff;padding:0.1rem 0.5rem;border-radius:10px;font-size:0.75rem;">🔴 HOJE!</span>';
        else if (du > 0) badge = `<span style="background:#1976d2;color:#fff;padding:0.1rem 0.5rem;border-radius:10px;font-size:0.75rem;">⏳ faltam ${du} dia(s)</span>`;
        else { badge = '<span style="background:#616161;color:#fff;padding:0.1rem 0.5rem;border-radius:10px;font-size:0.75rem;">✔ ocorrido/perdido</span>'; style = 'opacity:0.55;'; }
        return `
        <div class="quest-card" style="${style}margin-bottom:0.5rem;">
            <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                <strong>📅 ${evt.title}</strong> ${badge}
                <span style="opacity:0.7;font-size:0.85rem;">${evt.city ? '📍 ' + evt.city + ' · ' : ''}Dia ${evt.day}/Mês ${evt.month}/Ano ${evt.year}</span>
            </div>
            ${evt.description ? `<p style="font-size:0.85rem;margin:0.3rem 0 0;">${evt.description}</p>` : ''}
        </div>`;
    }).join('');
}

async function loadPlayerCalendar() {
    try {
        const resp = await fetch('/api/calendar');
        renderPlayerEvents(await resp.json());
    } catch(e) {}
}

socket.on('hunts_update', (data) => updateHuntCounter(data.used, data.limit));
socket.on('calendar_update', (data) => {
    renderPlayerEvents(data);
    loadHuntStatus();
    showNotification(`☀️ Um novo dia amanheceu! ${_playerCalDate(data.calendar)} — caçadas renovadas.`, 'info');
});
socket.on('calendar_event_soon', (data) => {
    playNotificationSound();
    showNotification(`📅 Evento em ${data.days_until} dia(s): ${data.event.title}${data.event.city ? ' em ' + data.event.city : ''}! Corra para chegar a tempo!`, 'warning');
    loadPlayerCalendar();
});
socket.on('calendar_event_today', (data) => {
    playNotificationSound();
    showNotification(`🔴 É HOJE: ${data.event.title}${data.event.city ? ' em ' + data.event.city : ''}!`, 'warning');
    loadPlayerCalendar();
});
socket.on('calendar_event_new', () => loadPlayerCalendar());
socket.on('calendar_event_updated', () => loadPlayerCalendar());
socket.on('calendar_event_deleted', () => loadPlayerCalendar());

document.addEventListener('DOMContentLoaded', () => {
    loadHuntStatus();
    loadPlayerCalendar();
});
