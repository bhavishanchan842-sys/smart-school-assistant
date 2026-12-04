const Charts = {
  renderAttendanceTrend(container, trendRows) {
    if (!container) return;
    if (!trendRows || trendRows.length === 0) {
      container.innerHTML = `<p class="muted">No attendance records yet.</p>`;
      return;
    }
    const w = 520;
    const h = 210;
    const padL = 36;
    const padB = 34;
    const padT = 18;
    const padR = 14;
    const chartW = w - padL - padR;
    const chartH = h - padT - padB;
    const barSlot = chartW / trendRows.length;
    const barW = Math.min(34, barSlot * 0.56);

    const bars = trendRows
      .map((row, idx) => {
        const rate = row.total_count ? Math.round((row.present_count / row.total_count) * 100) : 0;
        const barH = (rate / 100) * chartH;
        const x = padL + idx * barSlot + (barSlot - barW) / 2;
        const y = padT + chartH - barH;
        const label = row.date.slice(5);
        const color = rate >= 90 ? "#059669" : rate >= 75 ? "#2563eb" : "#e11d48";
        return `
          <g>
            <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="5" fill="${color}" opacity="0.9"></rect>
            <text x="${x + barW / 2}" y="${y - 5}" text-anchor="middle" font-size="10" font-weight="700" fill="#334155">${rate}%</text>
            <text x="${x + barW / 2}" y="${h - 12}" text-anchor="middle" font-size="10" fill="#64748b">${label}</text>
          </g>
        `;
      })
      .join("");

    container.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" class="chart-svg">
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + chartH}" stroke="#e2e8f0" />
        <line x1="${padL}" y1="${padT + chartH}" x2="${w - padR}" y2="${padT + chartH}" stroke="#cbd5e1" />
        <text x="6" y="${padT + 8}" font-size="10" fill="#94a3b8">100%</text>
        <text x="12" y="${padT + chartH / 2 + 4}" font-size="10" fill="#94a3b8">50%</text>
        ${bars}
      </svg>
    `;
  },

  renderSupportBreakdown(container, breakdownRows) {
    if (!container) return;
    if (!breakdownRows || breakdownRows.length === 0) {
      container.innerHTML = `<p class="muted">No student support data.</p>`;
      return;
    }
    const total = breakdownRows.reduce((acc, r) => acc + r.count, 0) || 1;
    const colorMap = {
      "On Track": "#059669",
      "Attendance Check-In": "#d97706",
      "Learning Support Needed": "#e11d48",
    };

    const items = breakdownRows
      .map((r) => {
        const pct = Math.round((r.count / total) * 100);
        const col = colorMap[r.support_status] || "#2563eb";
        return `
          <div style="margin-bottom: 12px;">
            <div style="display:flex; justify-content:space-between; font-size:0.86rem; font-weight:600; margin-bottom:5px;">
              <span>${r.support_status}</span>
              <span>${r.count} students (${pct}%)</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pct}%; background:${col};"></div>
            </div>
          </div>
        `;
      })
      .join("");

    container.innerHTML = `<div>${items}</div>`;
  },

  renderMarksTrajectory(container, marksRows) {
    if (!container) return;
    if (!marksRows || marksRows.length === 0) {
      container.innerHTML = `<p class="muted">No exam scores recorded yet.</p>`;
      return;
    }
    // Group by subject
    const bySubject = {};
    marksRows.forEach((m) => {
      if (!bySubject[m.subject]) bySubject[m.subject] = [];
      bySubject[m.subject].push(m);
    });

    container.innerHTML = Object.entries(bySubject)
      .map(([subj, scores]) => {
        const badges = scores
          .map((m) => {
            const cls = m.score >= 70 ? "badge-success" : m.score >= 50 ? "badge-warning" : "badge-danger";
            return `<span class="badge ${cls}">${m.exam_name}: ${Math.round(m.score)}/${Math.round(m.max_score)}</span>`;
          })
          .join(" → ");
        return `<div style="margin-bottom:10px;"><strong>${subj}:</strong> <div style="margin-top:4px; display:flex; gap:6px; flex-wrap:wrap; align-items:center;">${badges}</div></div>`;
      })
      .join("");
  },
};
