// One Lucide icon per subagent role.
import { Dynamic } from 'solid-js/web';
import { Hammer, Compass, ShieldCheck, Telescope, FlaskConical, Bot } from 'lucide-solid';
const MAP: Record<string, any> = { builder: Hammer, architect: Compass, reviewer: ShieldCheck, researcher: Telescope, tester: FlaskConical, solo: Bot };
export function RoleIcon(props: { role: string; color: string; size?: number }) {
  return <span class="role-ic" style={{ '--rc': props.color }}><Dynamic component={MAP[props.role] || Bot} size={props.size || 13} /></span>;
}
