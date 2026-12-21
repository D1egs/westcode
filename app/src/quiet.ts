import type { Resource } from 'solid-js';
/** read a resource without suspending: a refresh must never blank the page around it */
export const quiet = <T,>(r: Resource<T>): T | undefined => (r.state === 'ready' || r.state === 'refreshing' ? r.latest : undefined);
