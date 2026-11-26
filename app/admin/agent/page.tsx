import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { getAgentConfig } from '@/lib/agent-config';
import { isMailConfigured } from '@/lib/digest';
import { AgentConfig } from '@/models/AgentConfig';
import { Notification } from '@/models/Notification';
import AgentConfigForm from '@/components/modules/AgentConfigForm';
import { Bot } from 'lucide-react';

export default async function AdminAgentPage() {
  await requireAuth(['admin']);
  await connectToDatabase();

  const [config, doc, pendingCritical] = await Promise.all([
    getAgentConfig({ fresh: true }),
    AgentConfig.findOne({ cle: 'default' }).select('digestDernierEnvoi').lean(),
    Notification.countDocuments({ gravite: 'critique', lu: false, emailEnvoyeLe: null }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-teal-50 text-[#03c9d7] flex items-center justify-center shrink-0">
          <Bot className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">Configuration de l’Agent Notes</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Seuils, règles actives et email récapitulatif. Les changements s’appliquent aux prochaines notes enregistrées
            (dans un délai de 30 secondes au plus).
          </p>
        </div>
      </div>

      <AgentConfigForm
        config={config}
        smtpConfigured={isMailConfigured()}
        dernierEnvoi={doc?.digestDernierEnvoi ? new Date(doc.digestDernierEnvoi).toISOString() : null}
        pendingCritical={pendingCritical}
      />
    </div>
  );
}
