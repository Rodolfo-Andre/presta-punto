import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

/**
 * Escala verde de marca. El tono 500 admite texto blanco con contraste AA y el
 * 600 se usa para botones y enlaces sobre superficies claras.
 */
export const BRAND_GREEN = {
  50: '#effaf4',
  100: '#d7f3e2',
  200: '#b0e5c8',
  300: '#7bd3a6',
  400: '#45bb83',
  500: '#1a8059',
  600: '#14684a',
  700: '#12533d',
  800: '#104333',
  900: '#0d362a',
  950: '#062019',
} as const;

/**
 * Preset de PrestaPunto: extiende Aura con la marca verde, una escala de radios
 * más contenida y componentes financieros con más aire y foco visible.
 */
export const PrestaPuntoPreset = definePreset(Aura, {
  primitive: {
    borderRadius: {
      none: '0',
      xs: '2px',
      sm: '4px',
      md: '8px',
      lg: '10px',
      xl: '14px',
    },
  },
  semantic: {
    primary: {
      ...BRAND_GREEN,
      color: 'light-dark({primary.600}, {primary.400})',
      contrastColor: 'light-dark(#ffffff, {surface.900})',
      hoverColor: 'light-dark({primary.700}, {primary.300})',
      activeColor: 'light-dark({primary.800}, {primary.200})',
    },
    focusRing: {
      width: '2px',
      style: 'solid',
      color: '{primary.color}',
      offset: '2px',
      shadow: 'none',
    },
    formField: {
      paddingX: '0.75rem',
      paddingY: '0.5rem',
      borderRadius: '{border.radius.md}',
      focusRing: {
        width: '2px',
        style: 'solid',
        color: '{primary.color}',
        offset: '1px',
        shadow: 'none',
      },
      shadow: '0 1px 2px 0 rgba(15, 23, 42, 0.04)',
    },
    content: {
      borderRadius: '{border.radius.lg}',
    },
    overlay: {
      select: {
        borderRadius: '{border.radius.lg}',
      },
      popover: {
        borderRadius: '{border.radius.lg}',
      },
      modal: {
        borderRadius: '{border.radius.xl}',
        padding: '1.25rem',
        shadow: '0 20px 25px -5px rgba(15, 23, 42, 0.12), 0 8px 10px -6px rgba(15, 23, 42, 0.08)',
      },
    },
  },
  components: {
    button: {
      root: {
        borderRadius: '{form.field.border.radius}',
        paddingX: '1rem',
        paddingY: '0.5rem',
        label: {
          fontWeight: '600',
        },
        focusRing: {
          width: '2px',
          style: 'solid',
          offset: '2px',
        },
      },
    },
    tag: {
      root: {
        fontSize: '0.75rem',
        fontWeight: '600',
        padding: '0.1875rem 0.5rem',
        gap: '0.25rem',
        borderRadius: '{content.border.radius}',
      },
      // En oscuro, Aura pinta `contrast` con fondo blanco; se cambia por un
      // chip neutro oscuro para no romper la jerarquía de la pantalla.
      contrast: {
        background: 'light-dark({surface.900}, {surface.700})',
        color: 'light-dark({surface.0}, {surface.100})',
      },
    },
    datatable: {
      root: {
        transitionDuration: '0.15s',
      },
      headerCell: {
        padding: '0.75rem 0.875rem',
      },
      columnTitle: {
        fontWeight: '600',
      },
      bodyCell: {
        padding: '0.75rem 0.875rem',
      },
    },
    paginator: {
      root: {
        padding: '0.5rem 0.875rem',
      },
    },
    dialog: {
      header: {
        padding: '1.25rem 1.25rem 0.75rem',
      },
      content: {
        padding: '0 1.25rem 1.25rem',
      },
      footer: {
        padding: '0 1.25rem 1.25rem',
      },
      title: {
        fontSize: '1.125rem',
        fontWeight: '600',
      },
    },
    message: {
      content: {
        padding: '0.625rem 0.75rem',
        gap: '0.5rem',
      },
      text: {
        fontSize: '0.875rem',
        fontWeight: '500',
      },
    },
    toast: {
      root: {
        borderRadius: '{border.radius.lg}',
      },
      content: {
        padding: '0.875rem',
      },
    },
    menu: {
      root: {
        borderRadius: '{border.radius.lg}',
      },
    },
    skeleton: {
      root: {
        borderRadius: '{content.border.radius}',
      },
    },
  },
});
