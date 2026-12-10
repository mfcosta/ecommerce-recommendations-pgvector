export class View {
    constructor() {
        this.loadTemplate = this.loadTemplate.bind(this);
    }

    async loadTemplate(templatePath) {
        const response = await fetch(templatePath);
        return await response.text();
    }

    escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    replaceTemplate(template, data, { rawKeys = [] } = {}) {
        let result = template;
        const rawSet = new Set(rawKeys);
        for (const [key, value] of Object.entries(data)) {
            const safeValue = rawSet.has(key) ? String(value ?? '') : this.escapeHtml(value);
            result = result.replace(new RegExp(`{{${key}}}`, 'g'), safeValue);
        }
        return result;
    }
}
