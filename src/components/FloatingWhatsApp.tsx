import React from 'react';

export const FloatingWhatsApp: React.FC = () => {
  return (
    <a
      className="floating-whatsapp hover:scale-105 active:scale-95 group focus:outline-none"
      href="https://wa.me/97466963370?text=hi%20Ayan%20I%20found%20your%20Gaming%20website%20and%20wanted%20to%20get%20in%20touch%20for%20some%20details%20and%20questions."
      target="_blank"
      rel="noopener noreferrer"
      aria-label="chat with nasif on whatsapp"
      data-conversion="floating_whatsapp"
      data-variant="seo"
      title="Chat on WhatsApp"
    >
      <svg
        className="w-7 h-7 fill-current transition-transform duration-300 group-hover:rotate-12"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <path d="m17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1 -5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1 -1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.888 9.884m8.413-18.297a11.815 11.815 0 0 0 -8.41-3.488c-6.523 0-11.834 5.31-11.837 11.837 0 2.08.542 4.111 1.572 5.897l-1.669 6.098 6.241-1.637a11.787 11.787 0 0 0 5.693 1.462h.005c6.522 0 11.834-5.312 11.837-11.839 0-3.16-1.23-6.131-3.468-8.369" />
      </svg>
      {/* Pulse ping effect */}
      <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#25D366] opacity-75"></span>
        <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-400 border-2 border-slate-900"></span>
      </span>
    </a>
  );
};
