import { writeFile } from 'node:fs/promises';
import { generateNovemberDemo, renderDemoSql } from './demo-noviembre-2026.js';

const output = new URL('../supabase/migrations/004_demo_noviembre_2026.sql', import.meta.url);
await writeFile(output, renderDemoSql(generateNovemberDemo()), 'utf8');
console.log('Generada supabase/migrations/004_demo_noviembre_2026.sql');
