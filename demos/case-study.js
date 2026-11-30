import { escape } from "./ui.js";

export function renderCaseStudyLink() {
  return '<button class="product-button" type="button" data-portfolio-view="case">Посмотреть похожий разбор</button>';
}

export function renderCaseStudy(study) {
  return `
    <article class="case-study" aria-labelledby="caseTitle">
      <header class="case-hero">
        <p class="case-label">${escape(study.label)}</p>
        <h2 id="caseTitle" tabindex="-1">${escape(study.title)}</h2>
        <p>${escape(study.summary)}</p>
      </header>
      <div class="case-content">
        <div class="case-context">
          <section><h3>Задача</h3><p>${escape(study.problem)}</p></section>
          <section><h3>Решение</h3><p>${escape(study.solution)}</p></section>
        </div>
        <section class="case-flow"><h3>${escape(study.flowTitle)}</h3>
          <ol>${study.steps.map((step, index) =>
            `<li><span class="case-step-number" aria-hidden="true">${index + 1}</span>
              <strong>${escape(step.title)}</strong><span>${escape(step.detail)}</span></li>`).join("")}</ol>
        </section>
        <section class="case-proof"><div><h3>Что можно проверить в демо</h3>
          <ul>${study.checks.map((check) => `<li>${escape(check)}</li>`).join("")}</ul></div>
          <button type="button" class="case-try" data-portfolio-view="demo">${escape(study.demoButton || "Открыть демо")}</button>
        </section>
        <p class="case-note">${escape(study.note)}</p>
      </div>
    </article>`;
}
