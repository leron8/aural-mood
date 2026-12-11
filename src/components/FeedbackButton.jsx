import { useState } from 'react';
import {
  Box,
  Button,
  FormControl,
  FormHelperText,
  FormLabel,
  IconButton,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
  Textarea,
  Tooltip,
  useDisclosure,
} from '@chakra-ui/react';
import { useI18n } from '../i18n/context.js';
import { sendFeedback, FEEDBACK_LIMITS } from '../feedback/sendFeedback.js';

const TYPES = [
  { key: 'comment', emoji: '💬' },
  { key: 'feature', emoji: '💡' },
  { key: 'bug', emoji: '🐞' },
];

const fieldStyle = {
  bg: 'blackAlpha.400',
  borderColor: 'whiteAlpha.400',
  _hover: { borderColor: 'whiteAlpha.600' },
  _placeholder: { color: 'whiteAlpha.500' },
};

/**
 * Small floating button in the bottom corner that opens a modal for comments,
 * feature requests and bug reports. Submissions go to Firestore `feedback`,
 * where a Cloud Function emails them to the owner.
 */
export default function FeedbackButton() {
  const { t, language } = useI18n();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [type, setType] = useState('comment');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  // idle | sending | sent | error
  const [status, setStatus] = useState('idle');

  const close = () => {
    onClose();
    // Start fresh next time once a message went through; keep a draft otherwise.
    if (status === 'sent') {
      setMessage('');
      setContact('');
      setType('comment');
    }
    setStatus('idle');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!message.trim() || status === 'sending') return;
    setStatus('sending');
    try {
      await sendFeedback({ type, message, contact, language });
      setStatus('sent');
    } catch (error) {
      console.warn('Feedback could not be sent', error);
      setStatus('error');
    }
  };

  return (
    <>
      <Box position="fixed" bottom={{ base: 3, md: 5 }} insetEnd={{ base: 3, md: 5 }} zIndex={3}>
        <Tooltip label={t('feedback.button')} placement="top" openDelay={400}>
          <IconButton
            aria-label={t('feedback.button')}
            icon={<span aria-hidden="true">💬</span>}
            size="sm"
            isRound
            variant="outline"
            borderColor="whiteAlpha.300"
            bg="blackAlpha.400"
            opacity={0.55}
            backdropFilter="blur(4px)"
            _hover={{ opacity: 1, bg: 'blackAlpha.500' }}
            _focusVisible={{ opacity: 1, boxShadow: 'outline' }}
            onClick={onOpen}
          />
        </Tooltip>
      </Box>

      <Modal isOpen={isOpen} onClose={close} isCentered size="md">
        <ModalOverlay backdropFilter="blur(4px)" />
        <ModalContent
          as="form"
          onSubmit={handleSubmit}
          bg="#0b1c2c"
          color="white"
          border="1px"
          borderColor="whiteAlpha.300"
          mx={4}
        >
          <ModalHeader>{t('feedback.title')}</ModalHeader>
          <ModalCloseButton aria-label={t('feedback.close')} />

          {status === 'sent' ? (
            <>
              <ModalBody>
                <Text fontSize="sm" color="whiteAlpha.900" role="status">
                  {t('feedback.thanks')}
                </Text>
              </ModalBody>
              <ModalFooter>
                <Button size="sm" colorScheme="teal" onClick={close}>
                  {t('feedback.close')}
                </Button>
              </ModalFooter>
            </>
          ) : (
            <>
              <ModalBody>
                <Text fontSize="sm" color="whiteAlpha.800" mb={4}>
                  {t('feedback.intro')}
                </Text>

                <Box role="radiogroup" aria-label={t('feedback.typeLabel')} display="flex" gap={2} mb={4} flexWrap="wrap">
                  {TYPES.map(({ key, emoji }) => {
                    const selected = type === key;
                    return (
                      <Button
                        key={key}
                        role="radio"
                        aria-checked={selected}
                        size="sm"
                        borderRadius="full"
                        variant={selected ? 'solid' : 'outline'}
                        colorScheme={selected ? 'teal' : undefined}
                        color={selected ? undefined : 'whiteAlpha.900'}
                        borderColor="whiteAlpha.400"
                        _hover={selected ? undefined : { bg: 'whiteAlpha.100' }}
                        leftIcon={<span aria-hidden="true">{emoji}</span>}
                        onClick={() => setType(key)}
                      >
                        {t(`feedback.type.${key}`)}
                      </Button>
                    );
                  })}
                </Box>

                <FormControl isRequired mb={4}>
                  <FormLabel fontSize="sm">{t('feedback.messageLabel')}</FormLabel>
                  <Textarea
                    {...fieldStyle}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder={t(`feedback.placeholder.${type}`)}
                    maxLength={FEEDBACK_LIMITS.message}
                    rows={5}
                    autoFocus
                  />
                </FormControl>

                <FormControl>
                  <FormLabel fontSize="sm">{t('feedback.contactLabel')}</FormLabel>
                  <Input
                    {...fieldStyle}
                    type="email"
                    autoComplete="email"
                    value={contact}
                    onChange={(event) => setContact(event.target.value)}
                    maxLength={FEEDBACK_LIMITS.contact}
                  />
                  <FormHelperText color="whiteAlpha.600" fontSize="xs">
                    {t('feedback.contactHint')}
                  </FormHelperText>
                </FormControl>

                {status === 'error' && (
                  <Text fontSize="sm" color="red.300" mt={4} role="alert">
                    {t('feedback.error')}
                  </Text>
                )}
              </ModalBody>
              <ModalFooter gap={2}>
                <Button size="sm" variant="ghost" color="whiteAlpha.800" _hover={{ bg: 'whiteAlpha.100' }} onClick={close}>
                  {t('feedback.cancel')}
                </Button>
                <Button
                  size="sm"
                  colorScheme="teal"
                  type="submit"
                  isLoading={status === 'sending'}
                  isDisabled={!message.trim()}
                >
                  {t('feedback.send')}
                </Button>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </>
  );
}
