/**
 * @fileoverview Install page: one button where the browser offers it, and the
 *               taps to make by hand on each kind of device.
 * @module pages/landing/Install
 */
import { FaAndroid, FaApple, FaCheckCircle, FaDownload, FaLaptop } from "react-icons/fa";
import LoadingButton from "../../components/common/LoadingButton";
import PublicPage, { NextPage, PageHero } from "../../components/layout/landing/PublicPage";
import { install, useInstall } from "../../utills/install";

const devices = [
  { icon: FaAndroid, name: "Android phone", look: "bg-mint-soft", taps: ["Open BaadFaad in Chrome", "Tap the three dots at the top", "Tap “Add to Home screen”, then “Install”"] },
  { icon: FaApple, name: "iPhone or iPad", look: "bg-[#c9dcff]", taps: ["Open BaadFaad in Safari", "Tap Share, the square with an arrow", "Tap “Add to Home Screen”, then “Add”"] },
  { icon: FaLaptop, name: "Computer", look: "bg-marigold", taps: ["Open BaadFaad in Chrome or Edge", "Look at the right end of the address bar", "Click the install icon, then “Install”"] },
];

export default function Install() {
  const { offer, installed } = useInstall();
  return (
    <PublicPage title="Install">
      <PageHero className="bg-[#e6d2ff]" title="Install BaadFaad on your phone" text="Works offline, loads instantly and lives on your home screen. No app store required, and it updates itself." art="/art/phone.webp">
        {installed ? (
          <p role="status" className="mt-7 flex items-center gap-3 text-lg font-bold"><FaCheckCircle className="text-2xl text-leaf-dark" aria-hidden="true" />Installed on this device</p>
        ) : offer && (
          <LoadingButton size="lg" className="mt-7 w-full sm:w-auto" onClick={install} icon={<FaDownload aria-hidden="true" />}>Install app</LoadingButton>
        )}
      </PageHero>

      <section className="px-4 py-16 sm:px-6 lg:py-24">
        <div className="mx-auto w-full max-w-6xl">
          <h2 className="text-4xl">Three taps on any device</h2>
          <ul className="mt-10 grid gap-4 lg:grid-cols-3">
            {devices.map(({ icon: Icon, name, look, taps }) => (
              <li key={name} className={`rounded-[2rem] p-6 sm:p-7 ${look}`}>
                <Icon className="text-4xl" aria-hidden="true" />
                <h3 className="mt-4 text-2xl">{name}</h3>
                <ol className="mt-4 space-y-3">
                  {taps.map((tap, i) => (
                    <li key={tap} className="flex gap-3 text-lg">
                      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-white">{i + 1}</span>{tap}
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <NextPage title="No need to install" text="BaadFaad works the same in your browser." to="/help" label="Get help" />
    </PublicPage>
  );
}
