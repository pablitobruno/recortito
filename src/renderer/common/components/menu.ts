import { getContext, setContext } from 'svelte'

const KEY = Symbol('menu')
export interface MenuContext { close: () => void }
export const provideMenu = (menu: MenuContext): void => { setContext(KEY, menu) }
export const useMenu = (): MenuContext => {
  const menu = getContext<MenuContext | undefined>(KEY)
  if (!menu) throw new Error('MenuItem tiene que estar dentro de Menu')
  return menu
}
