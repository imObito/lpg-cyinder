interface LEDIndicatorsProps {
  tripped: boolean;
  gasAlert: boolean;
  deviceOnline: boolean;
  mode: 'demo' | 'hardware';
}

export function LEDIndicators({ tripped, gasAlert, deviceOnline, mode }: LEDIndicatorsProps) {
  const showState = mode === 'demo' || deviceOnline;
  const safeOn = showState && !tripped && !gasAlert;
  const redOn = showState && tripped;
  const yellowOn = showState && gasAlert;

  const leds = [
    {
      label: 'TRIPPED',
      pin: 'GPIO 13',
      active: redOn,
      color: '#EF4444',
      desc: 'Relay HIGH · Cut off',
    },
    {
      label: 'GAS ALERT',
      pin: 'GPIO 12',
      active: yellowOn,
      color: '#F59E0B',
      desc: 'Buzzer LOW · Active',
    },
    {
      label: 'SAFE',
      pin: 'GPIO 14',
      active: safeOn,
      color: '#38BDF8',
      desc: 'Normal operation',
    },
  ];

  return (
    <div className="glass-panel rounded-lg p-4 sm:p-6 flex flex-col justify-between h-full">
      <div>
        <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#F4F4F5]">
          Physical LED Mirror
        </h3>
        <p className="text-xs text-[#71717A] mt-1">
          {mode === 'hardware' && !deviceOnline
            ? 'Slave RX offline — LED state unconfirmed'
            : mode === 'demo'
            ? 'Simulated Slave RX indicator panel'
            : 'Hardware-confirmed Slave RX indicators'}
        </p>
      </div>

      <div className="mt-6 grid grid-cols-3 divide-x divide-white/[0.08] pt-2">
        {leds.map((led) => (
          <div key={led.label} className="flex flex-col items-center text-center px-1.5 sm:px-3 min-w-0">
            <div className="h-7 w-7 rounded-full flex items-center justify-center bg-[#0F1115] border border-white/[0.1]">
              <span
                className="h-3.5 w-3.5 rounded-full transition-colors duration-200"
                style={{
                  backgroundColor: led.active ? led.color : '#27272A',
                }}
              />
            </div>
            <div
              className="mt-3 text-[11px] sm:text-xs font-semibold tracking-wide whitespace-nowrap"
              style={{ color: led.active ? '#F4F4F5' : '#71717A' }}
            >
              {led.label}
            </div>
            <div className="mt-0.5 text-[10px] sm:text-[11px] font-mono text-[#71717A] whitespace-nowrap">{led.pin}</div>
            <div className="mt-1 text-[11px] text-[#A1A1AA] hidden sm:block">{led.desc}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
