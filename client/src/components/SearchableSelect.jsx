import React from 'react';
import Select from 'react-select';

/**
 * Reusable Searchable Select Component powered by react-select
 * Styled cleanly to match the Moto Spec dark theme
 */
export default function SearchableSelect({
  options = [],
  value,
  onChange,
  placeholder = 'Select or type to search...',
  isClearable = false,
  isDisabled = false,
  isLoading = false,
  isMono = false,
  className = '',
  menuPlacement = 'auto',
  ...props
}) {
  // Find current selected option object if value is a primitive string/number
  const selectedOption =
    options.find((opt) => String(opt.value) === String(value)) ||
    (value && typeof value === 'object' ? value : null);

  // Check if white / light mode is active
  const isLight = typeof document !== 'undefined' && document.documentElement.classList.contains('light');

  const customStyles = {
    control: (base, state) => ({
      ...base,
      backgroundColor: isLight ? '#ffffff' : '#0f172a',
      borderColor: state.isFocused ? '#10b981' : isLight ? '#cbd5e1' : '#334155',
      borderRadius: '0.75rem',
      padding: '1px 2px',
      fontSize: '0.75rem',
      minHeight: '38px',
      boxShadow: state.isFocused ? '0 0 0 1px #10b981' : 'none',
      fontFamily: isMono
        ? 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        : 'inherit',
      fontWeight: '600',
      cursor: 'pointer',
      '&:hover': {
        borderColor: state.isFocused ? '#10b981' : isLight ? '#94a3b8' : '#475569',
      },
    }),
    valueContainer: (base) => ({
      ...base,
      padding: '2px 8px',
    }),
    singleValue: (base) => ({
      ...base,
      color: isLight ? '#0f172a' : '#ffffff',
      fontWeight: '600',
      width: 'calc(100% - 8px)',
      display: 'flex',
      alignItems: 'center',
    }),
    placeholder: (base) => ({
      ...base,
      color: isLight ? '#94a3b8' : '#64748b',
      fontWeight: '500',
    }),
    input: (base) => ({
      ...base,
      color: isLight ? '#0f172a' : '#ffffff',
      fontFamily: isMono
        ? 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        : 'inherit',
    }),
    menu: (base) => ({
      ...base,
      backgroundColor: isLight ? '#ffffff' : '#0b1329',
      borderRadius: '0.75rem',
      border: isLight ? '1px solid #e2e8f0' : '1px solid #334155',
      boxShadow: isLight
        ? '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05)'
        : '0 20px 25px -5px rgba(0, 0, 0, 0.6), 0 8px 10px -6px rgba(0, 0, 0, 0.6)',
      overflow: 'hidden',
      zIndex: 9999,
      marginTop: '4px',
    }),
    menuPortal: (base) => ({
      ...base,
      zIndex: 9999,
    }),
    menuList: (base) => ({
      ...base,
      padding: '4px',
      maxHeight: '260px',
      '&::-webkit-scrollbar': {
        width: '6px',
      },
      '&::-webkit-scrollbar-track': {
        background: isLight ? '#f8fafc' : '#0f172a',
      },
      '&::-webkit-scrollbar-thumb': {
        background: isLight ? '#cbd5e1' : '#334155',
        borderRadius: '3px',
      },
    }),
    option: (base, state) => ({
      ...base,
      backgroundColor: state.isSelected
        ? '#059669'
        : state.isFocused
          ? (isLight ? '#f1f5f9' : '#1e293b')
          : 'transparent',
      color: state.isSelected
        ? '#ffffff'
        : state.isFocused
          ? (isLight ? '#0f172a' : '#f8fafc')
          : (isLight ? '#334155' : '#cbd5e1'),
      fontSize: '0.75rem',
      fontWeight: state.isSelected ? '700' : '500',
      fontFamily: isMono
        ? 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        : 'inherit',
      borderRadius: '0.5rem',
      padding: '8px 10px',
      cursor: 'pointer',
      margin: '2px 0',
      transition: 'background-color 0.15s ease',
      '&:active': {
        backgroundColor: '#047857',
      },
    }),
    dropdownIndicator: (base, state) => ({
      ...base,
      color: state.isFocused ? '#10b981' : '#64748b',
      padding: '6px 8px',
      '&:hover': {
        color: isLight ? '#0f172a' : '#ffffff',
      },
    }),
    clearIndicator: (base) => ({
      ...base,
      color: '#64748b',
      padding: '6px',
      '&:hover': {
        color: '#f87171',
      },
    }),
    indicatorSeparator: (base) => ({
      ...base,
      backgroundColor: isLight ? '#e2e8f0' : '#334155',
      margin: '6px 0',
    }),
    noOptionsMessage: (base) => ({
      ...base,
      color: '#64748b',
      fontSize: '0.75rem',
      padding: '12px',
    }),
  };

  return (
    <div className={`relative ${className}`}>
      <Select
        options={options}
        value={selectedOption}
        onChange={(opt) => onChange(opt ? opt.value : '')}
        placeholder={placeholder}
        isClearable={isClearable}
        isDisabled={isDisabled}
        isLoading={isLoading}
        isSearchable={true}
        styles={customStyles}
        menuPlacement={menuPlacement}
        menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
        menuPosition="fixed"
        {...props}
      />
    </div>
  );
}
