import { useState } from 'react';
import {
  Button,
  ListItem,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  OrderedList,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  useDisclosure,
} from '@chakra-ui/react';
import { useI18n } from '../i18n/context.js';
import usePwaInstall from '../hooks/usePwaInstall.js';
import { detectPlatform } from '../pwa/installPrompt.js';

// One tab per guide; each guide is a list of translated steps.
const GUIDES = [
  { key: 'ios', steps: ['install.ios.step1', 'install.ios.step2', 'install.ios.step3'] },
  { key: 'android', steps: ['install.android.step1', 'install.android.step2', 'install.android.step3'] },
  { key: 'desktop', steps: ['install.desktop.step1', 'install.desktop.step2', 'install.desktop.step3'] },
  { key: 'mac-safari', steps: ['install.macSafari.step1', 'install.macSafari.step2'] },
];

const TAB_LABELS = {
  ios: 'install.tab.ios',
  android: 'install.tab.android',
  desktop: 'install.tab.desktop',
  'mac-safari': 'install.tab.macSafari',
};

/**
 * "Install app" button. Where the browser supports it (Chrome, Edge, Samsung
 * Internet) it opens the native install dialog; everywhere else it opens a
 * guide with steps for this device, plus tabs for the other platforms.
 * Hidden when already running as the installed app.
 */
export default function InstallApp() {
  const { t } = useI18n();
  const { canPrompt, installed, install } = usePwaInstall();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [defaultTab] = useState(() =>
    Math.max(0, GUIDES.findIndex(({ key }) => key === detectPlatform()))
  );

  if (installed) return null;

  const handleClick = async () => {
    if (canPrompt) {
      await install();
    } else {
      onOpen();
    }
  };

  return (
    <>
      <Button
        size="sm"
        mx="auto"
        borderRadius="full"
        variant="outline"
        color="whiteAlpha.900"
        borderColor="whiteAlpha.400"
        bg="blackAlpha.400"
        _hover={{ bg: 'blackAlpha.500' }}
        _active={{ bg: 'blackAlpha.600' }}
        leftIcon={<span aria-hidden="true">📲</span>}
        onClick={handleClick}
      >
        {t('install.button')}
      </Button>

      <Modal isOpen={isOpen} onClose={onClose} isCentered size="md" scrollBehavior="inside">
        <ModalOverlay backdropFilter="blur(4px)" />
        <ModalContent bg="#0b1c2c" color="white" border="1px" borderColor="whiteAlpha.300" mx={4}>
          <ModalHeader>{t('install.title')}</ModalHeader>
          <ModalCloseButton aria-label={t('install.close')} />
          <ModalBody pb={6}>
            <Text fontSize="sm" color="whiteAlpha.800" mb={4}>
              {t('install.intro')}
            </Text>
            <Tabs defaultIndex={defaultTab} variant="soft-rounded" colorScheme="teal" size="sm" isLazy>
              <TabList flexWrap="wrap" gap={1}>
                {GUIDES.map(({ key }) => (
                  <Tab key={key} color="whiteAlpha.800">
                    {t(TAB_LABELS[key])}
                  </Tab>
                ))}
              </TabList>
              <TabPanels>
                {GUIDES.map(({ key, steps }) => (
                  <TabPanel key={key} px={1}>
                    <OrderedList spacing={2} fontSize="sm">
                      {steps.map((step) => (
                        <ListItem key={step}>{t(step)}</ListItem>
                      ))}
                    </OrderedList>
                  </TabPanel>
                ))}
              </TabPanels>
            </Tabs>
          </ModalBody>
        </ModalContent>
      </Modal>
    </>
  );
}
